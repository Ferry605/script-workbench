"""把用户提供的 5 张原图拆成两层：
  frame-N.webp   = 原图 + 品牌牌，仅把中间照片窗挖成透明（毒液随窗一起移出）
  sticker-N.webp = 从原图分离出的毒液/食物前景，透明背景，可拖动换位置
  ../home.webp   = 用户提供的首页参考图（右下角水印用同色背景覆盖）

去水印采用「整条底边裁掉再等比回缩」：水印全部落在最底部 5% 的装饰边内，
裁掉后不留任何 inpaint 残影、色块或条纹。
品牌替换采用「不透明白牌覆盖」而非逐像素修补：brand-N.png 是预先渲染好的
透明叠加层，内含用户提供的 Photography Studio logo（相机图形 + 文字，
全部取自 logo 原图像素）与顶部新英文 VENOM × PHOTOGRAPHY。
白牌 100% 不透明，100% 盖住串家物語 / フォトフレーム / Rilakkuma /
VENOM FRIEND / VENOM CHOCOLATE / ©2026 San-X 等旧商标，零残影、零色块。
首页图水印所在处本身是纯粉色，用上方同色像素覆盖，尺寸不变以免热区错位。
原始 jpg 原封不动保留在 frames/ 目录。
"""
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
W, H = 720, 1109          # 跟随用户原图比例 (≈0.649)，保证图片等比不变形
S = 2                      # mask 超采样，边缘抗锯齿

# 各图上沿：水印文字上沿再上移一点，确保整条水印被完整裁掉
CUT = {1: .948, 2: .952, 3: .938, 4: .948, 5: .952}
HOME_SRC = r'C:\Users\Lenovo\Documents\xwechat_files\wxid_e12cpislq17222_f051\temp\RWTemp\2026-12\06627fcc2f07818926050478066031f1\6b5cda3dc1bd58aee387cb13e6c08937.jpg'


def strip_bottom(bgr, cut):
    """裁掉含水印的底边，再等比回缩到原尺寸：无修补像素、无残影。"""
    h = bgr.shape[0]
    return cv2.resize(bgr[:max(1, int(cut * h)), :], (W, H), interpolation=cv2.INTER_AREA)


def apply_brand(bgr, idx):
    """贴上预渲染的品牌叠加层：白牌 + 用户 logo / VENOM × PHOTOGRAPHY。"""
    p = os.path.join(ROOT, 'brand-%d.png' % idx)
    if not os.path.exists(p):
        raise RuntimeError('缺少品牌叠加层：' + p)
    ov = np.array(Image.open(p).convert('RGBA'))
    rgb = ov[:, :, :3][:, :, ::-1].astype(np.float32)
    a = (ov[:, :, 3].astype(np.float32) / 255.0)[:, :, None]
    return (bgr.astype(np.float32) * (1 - a) + rgb * a).astype(np.uint8)


def clean_home_corner(bgr):
    """首页右下角是纯粉背景：用上方同色像素整块覆盖水印，尺寸与热区坐标保持不变。"""
    h, w = bgr.shape[:2]
    y0, x0 = int(.945 * h), int(.735 * w)
    above = bgr[y0 - 30:y0 - 6, x0:w]
    g = cv2.cvtColor(above, cv2.COLOR_BGR2GRAY).astype(np.float32)
    s = above.max(2).astype(np.float32) - above.min(2).astype(np.float32)
    sel = (g > 150) & (s < 70)
    if sel.sum() < 200:
        sel = np.ones(g.shape, bool)
    base = np.median(above[sel], axis=0).astype(np.uint8)
    out = bgr.copy()
    out[y0:h, x0:w] = base
    return out


# 每张图中间「照片窗」相对坐标 + 毒液贴纸所在的矩形（相对坐标，用于 GrabCut）
CFG = [
    dict(box=(.075, .198, .925, .872), kind='curve', depth=.024, cut=(.06, .45, .95, .83)),  # 1 黑毒液+巧克力
    dict(box=(.112, .142, .888, .888), kind='round', radius=.035, cut=(.10, .48, .92, .90)), # 2 红白毒液+烤串
    dict(box=(.102, .215, .898, .855), kind='rect',                cut=(.13, .54, .88, .83)), # 3 红黑毒液+炸鸡
    dict(box=(.113, .222, .887, .872), kind='curve', depth=.020, cut=(.11, .41, .91, .87)),  # 4 灰毒液+汉堡
    dict(box=(.128, .152, .872, .885), kind='round', radius=.030, cut=(.14, .50, .87, .87)), # 5 睡毒液+月亮
]


def window_mask(cfg):
    m = Image.new('L', (W * S, H * S), 0)
    d = ImageDraw.Draw(m)
    x0, y0, x1, y1 = cfg['box']
    X0, Y0, X1, Y1 = x0 * W * S, y0 * H * S, x1 * W * S, y1 * H * S
    if cfg['kind'] == 'round':
        d.rounded_rectangle([X0, Y0, X1, Y1], radius=cfg['radius'] * W * S, fill=255)
    elif cfg['kind'] == 'curve':
        pts = []
        for i in range(41):
            t = i / 40.0
            pts.append((X0 + (X1 - X0) * t,
                        Y0 + cfg['depth'] * H * S * (1 - (2 * t - 1) ** 2)))
        pts += [(X1, Y1), (X0, Y1)]
        d.polygon(pts, fill=255)
    else:
        d.rectangle([X0, Y0, X1, Y1], fill=255)
    return np.array(m.resize((W, H), Image.LANCZOS)).astype(np.uint8)


def _extract_sticker_crop(crop, tol, seal_bottom=True):
    """从贴纸矩形里分离前景：边框洪水填充 + 边缘抗锯齿 + 背景色去污染。

    相比 GrabCut， this 不会把粉色/黄色背景留成一整块，也不会把贴纸边缘
    啃出白边。细长的相框内边线条作为独立连通块剔除；主体上的触须、牙齿、
    飘带都与主体相连，因此不会被误删。
    """
    h, w = crop.shape[:2]
    sm = cv2.GaussianBlur(crop, (3, 3), .6)
    gray = cv2.cvtColor(sm, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 35, 110)
    barrier = cv2.dilate(edges, np.ones((3, 3), np.uint8)) > 0
    im = sm.copy()
    im[barrier] = 0

    mask = np.zeros((h + 2, w + 2), np.uint8)
    flags = 4 | cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE | (255 << 8)
    seeds = [(x, 0) for x in range(0, w, max(4, w // 12))]
    if seal_bottom:
        seeds += [(x, h - 1) for x in range(0, w, max(4, w // 12))]
    seeds += [(x, y) for y in range(0, h, max(4, h // 12)) for x in (0, w - 1)]
    for s in seeds:
        if mask[s[1] + 1, s[0] + 1] or im[s[1], s[0]].max() == 0:
            continue
        cv2.floodFill(im, mask, s, 0, (tol,) * 3, (tol,) * 3, flags)
    bg = mask[1:-1, 1:-1].astype(bool)

    # 只有与矩形边界连通的背景才算背景，避免把云朵/眼睛等内部白色区域挖空
    n, lab, stats, _ = cv2.connectedComponentsWithStats(bg.astype(np.uint8), 4)
    border_labels = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    border_labels.discard(0)
    bg = np.isin(lab, list(border_labels))
    bg[0, :] = True; bg[:, 0] = True; bg[:, -1] = True
    if seal_bottom:
        bg[-1, :] = True
    # 毒液本体、彩色描边和深色细节一律保护：不允许被当作背景挖掉
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    protect = (hsv[:, :, 1] > 45) & (hsv[:, :, 2] < 225)
    bg[protect] = False
    fg = ~bg

    # 去掉远处散点与相框内边留下的细长竖/横线
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg.astype(np.uint8), 8)
    if n > 1:
        areas = stats[1:, cv2.CC_STAT_AREA]
        main = 1 + int(np.argmax(areas))
        mx, my, mw, mh = stats[main, :4]
        keep = np.zeros_like(fg)
        for i in range(1, n):
            x, y, ww, hh, area = stats[i]
            near = not (x + ww < mx - 25 or x > mx + mw + 25 or
                        y + hh < my - 25 or y > my + mh + 25)
            frame_line = ((ww <= 32 and hh > h * .55) or
                          (hh <= 32 and ww > w * .55))
            if i == main or (near and area >= 8 and not frame_line):
                keep |= (lab == i)
        fg = keep

    # 边缘 2px 过渡带：用邻近前景色反推 alpha，并把混入的背景色从边缘剥离
    core = cv2.erode(fg.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    if core.sum() < 100:
        core = fg
    f = crop.astype(np.float32)
    cm = core.astype(np.float32)
    den = cv2.GaussianBlur(cm, (0, 0), 2)
    fg_color = cv2.GaussianBlur(f * cm[:, :, None], (0, 0), 2) / np.maximum(den, 1e-4)[:, :, None]

    border = np.zeros((h, w), bool)
    border[0, :] = border[-1, :] = True
    border[:, 0] = border[:, -1] = True
    paper = np.median(f[border], axis=0).astype(np.float32)

    alpha = np.zeros((h, w), np.float32)
    alpha[core] = 1.0
    band = (~core) & fg
    if band.any():
        c = f[band]; fc = fg_color[band]
        d = fc - paper
        dd = (d * d).sum(1) + 1e-4
        a = np.clip(((c - paper) * d).sum(1) / dd, .04, 1.0)
        flat = dd < 1600
        if flat.any():
            lum = c.max(1)
            a[flat] = np.clip((paper.max() - lum[flat]) / 35.0, .04, 1.0)
        alpha[band] = a
        f[band] = np.clip(paper + (c - paper) / a[:, None], 0, 255)
    f[bg] = fg_color[bg]
    # 彩色/深色毒液像素保留原图 RGB，并强制不透明，避免边缘去污染改变本体颜色
    f[protect] = crop[protect].astype(np.float32)
    alpha[protect] = 1.0
    return (alpha * 255).round().clip(0, 255).astype(np.uint8), f.astype(np.uint8)


def cut_sticker(bgr, rgb, cfg, win, idx):
    """返回整张画布的透明通道与去底污染后的 RGB。"""
    x0, y0, x1, y1 = cfg['cut']
    rx, ry = int(x0 * W), int(y0 * H)
    rw, rh = int((x1 - x0) * W), int((y1 - y0) * H)
    crop = bgr[ry:ry + rh, rx:rx + rw]
    a_crop, rgb_crop = _extract_sticker_crop(crop, 22 if idx == 1 else 18, seal_bottom=(idx != 2))
    # 款式 2 的粉色内框白边与贴纸白描边在左下角连成一体：
    # 只切掉两侧近白色细条，彩色触须和本体完全保留
    if idx == 2:
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        pale = (hsv[:, :, 1] < 40) & (hsv[:, :, 2] > 180)
        a_crop[:, :16][pale[:, :16]] = 0
        a_crop[:, -16:][pale[:, -16:]] = 0
    a_crop = (a_crop.astype(np.float32) *
              (win[ry:ry + rh, rx:rx + rw].astype(np.float32) / 255.0)).astype(np.uint8)

    a = np.zeros((H, W), np.uint8)
    out_rgb = rgb.copy()
    a[ry:ry + rh, rx:rx + rw] = a_crop
    out_rgb[ry:ry + rh, rx:rx + rw] = rgb_crop[:, :, ::-1]
    return a, out_rgb


def split(idx, cfg):
    src = os.path.join(ROOT, 'frame-%d.jpg' % idx)
    bgr0 = cv2.imread(src, cv2.IMREAD_COLOR)
    if bgr0 is None:
        raise RuntimeError('读不到 ' + src)
    # 裁掉含 AI 水印的底边并等比回缩，再贴品牌牌覆盖旧商标
    bgr = strip_bottom(bgr0, CUT[idx])
    bgr = apply_brand(bgr, idx)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    win = window_mask(cfg)

    frame = np.dstack([rgb, 255 - win]).astype(np.uint8)
    Image.fromarray(frame, 'RGBA').save(
        os.path.join(ROOT, 'frame-%d.webp' % idx), 'WEBP', quality=88, method=6)

    a, sticker_rgb = cut_sticker(bgr, rgb, cfg, win, idx)
    sticker = np.dstack([sticker_rgb, a]).astype(np.uint8)
    Image.fromarray(sticker, 'RGBA').save(
        os.path.join(ROOT, 'sticker-%d.webp' % idx), 'WEBP', lossless=True, method=6)

    comp = Image.fromarray(np.full((H, W, 3), 216, np.uint8), 'RGB').convert('RGBA')
    comp.alpha_composite(Image.fromarray(frame, 'RGBA'))
    comp.alpha_composite(Image.fromarray(sticker, 'RGBA'))
    side = Image.new('RGB', (W * 2 + 20, H), 'white')
    side.paste(Image.fromarray(rgb, 'RGB'), (0, 0))
    side.paste(comp.convert('RGB'), (W + 20, 0))
    side.save(os.path.join(ROOT, '_check-%d.jpg' % idx), quality=88)

    print('frame-%d: 窗 %.0f%% · 毒液 %.1f%% · frame %dKB · sticker %dKB' % (
        idx, float((win > 128).mean()) * 100, float((a > 128).mean()) * 100,
        os.path.getsize(os.path.join(ROOT, 'frame-%d.webp' % idx)) // 1024,
        os.path.getsize(os.path.join(ROOT, 'sticker-%d.webp' % idx)) // 1024))


def build_home():
    if not os.path.exists(HOME_SRC):
        print('home: 跳过（本机未找到首页参考图，使用已提交的 home.webp）')
        return
    bgr = cv2.imread(HOME_SRC, cv2.IMREAD_COLOR)
    if bgr is None:
        return
    bgr = clean_home_corner(bgr)
    out = os.path.join(ROOT, '..', 'home.webp')
    Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)).save(
        out, 'WEBP', quality=88, method=6)
    print('home.webp %dKB' % (os.path.getsize(out) // 1024))


for i, c in enumerate(CFG, 1):
    split(i, c)
build_home()
print('done')
