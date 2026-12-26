package com.whoop.community;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "NativePedometer",
    permissions = {
        @Permission(
            strings = { Manifest.permission.ACTIVITY_RECOGNITION },
            alias = "activity"
        )
    }
)
public class NativePedometerPlugin extends Plugin implements SensorEventListener {

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private boolean isListening = false;

    private int initialStepCount = -1;
    private int currentSessionSteps = 0;
    private long lastStepTimestamp = 0;

    @Override
    public void load() {
        super.load();
        Context context = getContext();
        if (context != null) {
            sensorManager = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager != null) {
                stepCounterSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
                stepDetectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
            }
        }
    }

    @PluginMethod
    public void getStepStatus(PluginCall call) {
        JSObject ret = new JSObject();
        boolean hasHardware = (stepCounterSensor != null || stepDetectorSensor != null);
        ret.put("isHardwareAvailable", hasHardware);
        ret.put("isListening", isListening);
        ret.put("currentSessionSteps", currentSessionSteps);
        ret.put("hasStepCounter", stepCounterSensor != null);
        ret.put("hasStepDetector", stepDetectorSensor != null);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ret.put("hasPermission", getPermissionState("activity") == com.getcapacitor.PermissionState.GRANTED);
        } else {
            ret.put("hasPermission", true);
        }

        call.resolve(ret);
    }

    @PluginMethod
    public void startTracking(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (getPermissionState("activity") != com.getcapacitor.PermissionState.GRANTED) {
                requestPermissionForAlias("activity", call, "activityPermissionCallback");
                return;
            }
        }
        registerSensorListeners(call);
    }

    @PermissionCallback
    private void activityPermissionCallback(PluginCall call) {
        if (getPermissionState("activity") == com.getcapacitor.PermissionState.GRANTED) {
            registerSensorListeners(call);
        } else {
            call.reject("ACTIVITY_RECOGNITION permission denied by user");
        }
    }

    private void registerSensorListeners(PluginCall call) {
        if (sensorManager == null) {
            call.reject("SensorManager is unavailable on this device");
            return;
        }

        if (stepCounterSensor == null && stepDetectorSensor == null) {
            call.reject("No hardware step sensor (TYPE_STEP_COUNTER / TYPE_STEP_DETECTOR) found on this device");
            return;
        }

        if (!isListening) {
            boolean registered = false;
            if (stepCounterSensor != null) {
                registered = sensorManager.registerListener(this, stepCounterSensor, SensorManager.SENSOR_DELAY_UI);
            }
            if (stepDetectorSensor != null) {
                boolean detRegistered = sensorManager.registerListener(this, stepDetectorSensor, SensorManager.SENSOR_DELAY_UI);
                registered = registered || detRegistered;
            }

            isListening = registered;
        }

        JSObject ret = new JSObject();
        ret.put("success", isListening);
        ret.put("currentSessionSteps", currentSessionSteps);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        if (sensorManager != null && isListening) {
            sensorManager.unregisterListener(this);
            isListening = false;
        }
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void resetSession(PluginCall call) {
        initialStepCount = -1;
        currentSessionSteps = 0;
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        long now = System.currentTimeMillis();

        if (event.sensor.getType() == Sensor.TYPE_STEP_COUNTER) {
            int totalStepsSinceBoot = (int) event.values[0];
            if (initialStepCount < 0) {
                initialStepCount = totalStepsSinceBoot;
            }
            int delta = totalStepsSinceBoot - initialStepCount;
            if (delta >= 0 && delta != currentSessionSteps) {
                currentSessionSteps = delta;
                lastStepTimestamp = now;
                emitStepEvent(1, totalStepsSinceBoot);
            }
        } else if (event.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            if (event.values[0] == 1.0f) {
                currentSessionSteps++;
                lastStepTimestamp = now;
                emitStepEvent(1, currentSessionSteps);
            }
        }
    }

    private void emitStepEvent(int deltaSteps, int cumulativeSteps) {
        JSObject data = new JSObject();
        data.put("delta", deltaSteps);
        data.put("steps", cumulativeSteps);
        data.put("sessionSteps", currentSessionSteps);
        data.put("timestamp", System.currentTimeMillis());
        data.put("source", "native_pedometer");
        notifyListeners("stepEvent", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No-op
    }

    @Override
    protected void handleOnDestroy() {
        if (sensorManager != null && isListening) {
            sensorManager.unregisterListener(this);
            isListening = false;
        }
        super.handleOnDestroy();
    }
}
