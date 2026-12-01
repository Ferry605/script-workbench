"""把用户提供的 5 张原图拆成两层（不重绘任何内容，全部是原图像素）：
  frame-N.webp   = 原图，仅把中间照片窗挖成透明（毒液随窗一起移出）
  sticker-N.webp = 从原图分离出的毒液/食物前景，透明背景，可拖动换位置
  ../home.webp   = 用户提供的首页参考图（右下角水印用同色背景覆盖）

去水印采用「整条底边裁掉再等比回缩」：水印全部落在最底部 5% 的装饰边内，
裁掉后不留任何 inpaint 残影、色块或条纹；除这一条底边外，其余像素全部是原图。
首页图水印所在处本身是纯粉色，直接用上方同色像素覆盖，尺寸不变以免热区错位。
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


def cut_sticker(bgr, rgb, cfg, win):
    """GrabCut 分离毒液前景；灰底、渐变、阴影判为背景。"""
    x0, y0, x1, y1 = cfg['cut']
    rx, ry, rw, rh = int(x0 * W), int(y0 * H), int((x1 - x0) * W), int((y1 - y0) * H)

    mask = np.full((H, W), cv2.GC_BGD, np.uint8)
    mask[ry:ry + rh, rx:rx + rw] = cv2.GC_PR_FGD
    mask[win < 128] = cv2.GC_BGD
    mask[ry:ry + 10, rx:rx + rw] = cv2.GC_PR_BGD
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(bgr, mask, None, bgd, fgd, 7, cv2.GC_INIT_WITH_MASK)
    fg = ((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD)).astype(np.uint8)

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
    # 裁掉含 AI 水印的底边并等比回缩，其余像素全部来自原图
    bgr = strip_bottom(bgr0, CUT[idx])
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    win = window_mask(cfg)

    frame = np.dstack([rgb, 255 - win]).astype(np.uint8)
    Image.fromarray(frame, 'RGBA').save(
        os.path.join(ROOT, 'frame-%d.webp' % idx), 'WEBP', quality=88, method=6)

    a = cut_sticker(bgr, rgb, cfg, win)
    sticker = np.dstack([rgb, a]).astype(np.uint8)
    Image.fromarray(sticker, 'RGBA').save(
        os.path.join(ROOT, 'sticker-%d.webp' % idx), 'WEBP', quality=90, method=6)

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
