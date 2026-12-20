import numpy as np, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FONT = '/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf'
def make(size=1024, scale=1.0, out='/tmp/icon.png', charpath='/tmp/ic_char.png', text=True):
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    # 背景：黒に近い灰色、顔の後ろに赤い警告の光
    base = np.array([18, 19, 23], np.float32)
    d = np.sqrt(((xx - 512) / 520) ** 2 + ((yy - 420) / 470) ** 2)
    glow = np.clip(1 - d, 0, 1) ** 1.6
    bg = base + glow[..., None] * np.array([150, 22, 14], np.float32)
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    # 下の黄色と黒の警告しま
    ch = Image.open(charpath)
    cw = int(S * scale * 1.0)
    ch = ch.resize((cw, cw), Image.LANCZOS)
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ox = (S - cw) // 2; oy = int((S - cw) / 2 + S * 0.0 * scale)
    # 影
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sh.paste((0, 0, 0, 170), (ox, oy + 12), ch.split()[3])
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(18)))
    layer.paste(ch, (ox, oy), ch)
    img = Image.alpha_composite(img, layer)
    if text:
        # 下のほうを暗くして文字を読みやすく
        g = np.clip((yy - S * (0.5 + 0.06 * scale)) / (S * 0.24 * scale), 0, 1) ** 1.1
        dark = np.dstack([np.zeros((S, S, 3)), g * 245]).astype(np.uint8)
        img = Image.alpha_composite(img, Image.fromarray(dark, 'RGBA'))
        fs = int(250 * scale)
        f = ImageFont.truetype(FONT, fs)
        try: f.set_variation_by_axes([850])
        except Exception as e: print('var', e)
        t = 'LIAR'; sp = int(fs * 0.06)
        widths = [f.getbbox(c)[2] - f.getbbox(c)[0] for c in t]
        adv = [f.getlength(c) for c in t]
        total = sum(adv) + sp * (len(t) - 1)
        x0 = (S - total) / 2
        bb = f.getbbox('LIAR')
        ytop = int(S * 0.5 + S * 0.5 * scale) - int(S * 0.085 * scale) - (bb[3])
        tl = Image.new('RGBA', (S, S), (0, 0, 0, 0)); dr = ImageDraw.Draw(tl)
        x = x0
        for i, c in enumerate(t):
            dr.text((x, ytop + int(fs * 0.035)), c, font=f, fill=(110, 18, 9, 255))
            x += adv[i] + sp
        shadow = tl.filter(ImageFilter.GaussianBlur(1))
        img = Image.alpha_composite(img, shadow)
        tl = Image.new('RGBA', (S, S), (0, 0, 0, 0)); dr = ImageDraw.Draw(tl)
        x = x0
        for i, c in enumerate(t):
            dr.text((x, ytop), c, font=f, fill=(242, 189, 18, 255))
            x += adv[i] + sp
        img = Image.alpha_composite(img, tl)
    img = img.convert('RGB').resize((size, size), Image.LANCZOS)
    img.save(out)
if __name__ == '__main__':
    make(1024, 1.0, '/tmp/icon_full.png')
