import os
from PIL import Image, ImageDraw

def render_whoop_splash(width, height):
    # Create pure black RGB image
    im = Image.new('RGB', (width, height), (0, 0, 0))
    
    # Render emblem in super-sampled resolution for maximum crispness
    scale = 4
    min_dim = min(width, height)
    logo_size = int(min_dim * 0.28) # proportional elegant size in center
    logo_canvas_sz = logo_size * scale
    
    logo_im = Image.new('RGBA', (logo_canvas_sz, logo_canvas_sz), (0, 0, 0, 0))
    draw = ImageDraw.Draw(logo_im)
    
    cx, cy = logo_canvas_sz / 2.0, logo_canvas_sz / 2.0
    r = logo_canvas_sz * 0.42
    
    ring_width = int(max(2, r * 0.15))
    stroke_width = int(max(2, r * 0.16))
    
    # Outer white ring
    ring_box = [cx - r, cy - r, cx + r, cy + r]
    draw.ellipse(ring_box, outline=(255, 255, 255, 255), width=ring_width)
    
    # Disconnected top-left stroke
    p1 = (cx - 0.44 * r, cy - 0.42 * r)
    p2 = (cx - 0.22 * r, cy + 0.05 * r)
    draw.line([p1, p2], fill=(255, 255, 255, 255), width=stroke_width)
    
    # Center-left upward slash
    p3 = (cx - 0.33 * r, cy + 0.46 * r)
    p4 = (cx + 0.04 * r, cy - 0.42 * r)
    draw.line([p3, p4], fill=(255, 255, 255, 255), width=stroke_width)
    
    # Right connected V
    p5 = (cx - 0.08 * r, cy - 0.14 * r)
    p6 = (cx + 0.22 * r, cy + 0.46 * r)
    p7 = (cx + 0.48 * r, cy - 0.42 * r)
    draw.line([p5, p6, p7], fill=(255, 255, 255, 255), width=stroke_width, joint='miter')
    
    # Downscale emblem
    final_logo = logo_im.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
    
    # Paste centered onto black background
    offset_x = (width - logo_size) // 2
    offset_y = (height - logo_size) // 2
    im.paste(final_logo, (offset_x, offset_y), final_logo)
    
    return im

base = r'C:\مشاريع mit\بناء تطبيق ساعه whoop\android\app\src\main\res'

splash_targets = [
    ('drawable', 480, 320),
    ('drawable-port-mdpi', 320, 480),
    ('drawable-port-hdpi', 480, 800),
    ('drawable-port-xhdpi', 720, 1280),
    ('drawable-port-xxhdpi', 960, 1600),
    ('drawable-port-xxxhdpi', 1280, 1920),
    ('drawable-land-mdpi', 480, 320),
    ('drawable-land-hdpi', 800, 480),
    ('drawable-land-xhdpi', 1280, 720),
    ('drawable-land-xxhdpi', 1600, 960),
    ('drawable-land-xxxhdpi', 1920, 1280),
]

for folder, w, h in splash_targets:
    target_dir = os.path.join(base, folder)
    os.makedirs(target_dir, exist_ok=True)
    out_path = os.path.join(target_dir, 'splash.png')
    splash = render_whoop_splash(w, h)
    splash.save(out_path, format='PNG')
    print(f'Generated splash for {folder}: {w}x{h}')

print('All splash screens generated successfully.')
