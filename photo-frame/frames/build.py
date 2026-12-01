"""把用户提供的 5 张原图拆成两层（不重绘任何内容，全部是原图像素）：
  frame-N.webp   = 原图，仅把中间照片窗挖成透明（毒液随窗一起移出）
  sticker-N.webp = 从原图分离出的毒液/食物前景，透明背景，可拖动换位置
原始 jpg 原封不动保留在 frames/ 目录。
"""
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.abspath(__file__))
W, H = 720, 1109          # 跟随用户原图比例 (≈0.649)，保证图片等比不变形
S = 2                      # mask 超采样，边缘抗锯齿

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


def cut_sticker(bgr, rgb, cfg, win):
    """GrabCut 分离毒液前景；灰底、渐变、阴影判为背景。"""
    x0, y0, x1, y1 = cfg['cut']
    rx, ry, rw, rh = int(x0 * W), int(y0 * H), int((x1 - x0) * W), int((y1 - y0) * H)

    mask = np.full((H, W), cv2.GC_BGD, np.uint8)
    # 矩形内先标可能前景，照片窗之外强制背景
    mask[ry:ry + rh, rx:rx + rw] = cv2.GC_PR_FGD
    mask[win < 128] = cv2.GC_BGD
    # 矩形边缘一圈给确定的背景种子，让 GrabCut 学到灰底颜色
    mask[ry:ry + 10, rx:rx + rw] = cv2.GC_PR_BGD
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(bgr, mask, None, bgd, fgd, 7, cv2.GC_INIT_WITH_MASK)
    fg = ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8)

    # 只保留面积足够大的连通块，去掉 JPEG 零星噪点
    cnt, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    keep = np.zeros_like(fg)
    for i in range(1, cnt):
        if stats[i, cv2.CC_STAT_AREA] >= 260:
            keep |= (lab == i).astype(np.uint8)
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    keep = cv2.morphologyEx(keep, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))

    a = cv2.GaussianBlur(keep * 255.0, (0, 0), .65)
    return np.clip(a * (win / 255.0), 0, 255).astype(np.uint8)


def split(idx, cfg):
    src = os.path.join(ROOT, 'frame-%d.jpg' % idx)
    bgr0 = cv2.imread(src, cv2.IMREAD_COLOR)
    if bgr0 is None:
        raise RuntimeError('读不到 ' + src)
    bgr = cv2.resize(bgr0, (W, H), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    win = window_mask(cfg)

    # 相框层：窗内透明，其余完全是原图像素
    frame = np.dstack([rgb, 255 - win]).astype(np.uint8)
    Image.fromarray(frame, 'RGBA').save(
        os.path.join(ROOT, 'frame-%d.webp' % idx), 'WEBP', quality=88, method=6)

    # 毒液层：从原图分离，透明背景
    a = cut_sticker(bgr, rgb, cfg, win)
    sticker = np.dstack([rgb, a]).astype(np.uint8)
    Image.fromarray(sticker, 'RGBA').save(
        os.path.join(ROOT, 'sticker-%d.webp' % idx), 'WEBP', quality=90, method=6)

    # 对照图：左=原图，右=灰底(模拟照片)+相框+毒液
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


for i, c in enumerate(CFG, 1):
    split(i, c)
print('done')
