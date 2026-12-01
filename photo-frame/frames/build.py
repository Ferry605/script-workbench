"""把用户提供的 5 张原图拆成两层（不重绘任何内容，全部是原图像素）：
  frame-N.webp   = 原图，仅把中间照片窗挖成透明（毒液随窗一起移出）
  sticker-N.webp = 从原图分离出的毒液/食物前景，透明背景，可拖动换位置
  ../home.webp   = 用户提供的首页参考图（已去掉右下角 AI 生成水印）
原始 jpg 原封不动保留在 frames/ 目录；只重建每张图右下角那一小条水印行，其余像素原样。
"""
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw
from numpy.lib.stride_tricks import sliding_window_view

ROOT = os.path.dirname(os.path.abspath(__file__))
W, H = 720, 1109          # 跟随用户原图比例 (≈0.649)，保证图片等比不变形
S = 2                      # mask 超采样，边缘抗锯齿

# 右下角「豆包 AI 生成」水印所在行（相对整图坐标）；0 = 首页参考图
WM_BOX = {
    0: (.760, .930, 1.0, 1.0),
    1: (.760, .930, 1.0, 1.0),
    2: (.760, .950, 1.0, 1.0),
    3: (.760, .940, 1.0, 1.0),
    4: (.760, .940, 1.0, 1.0),
    5: (.760, .950, 1.0, 1.0),
}
HOME_SRC = r'C:\Users\Lenovo\Documents\xwechat_files\wxid_e12cpislq17222_f051\temp\RWTemp\2026-12\06627fcc2f07818926050478066031f1\6b5cda3dc1bd58aee387cb13e6c08937.jpg'


def row_colors(target, step=24):
    """每行主导背景色：量化后取像素最多的一类，再取该类均值。"""
    bh = target.shape[0]
    q = (target // step) * step
    out = np.zeros((bh, 3), np.float32)
    for j in range(bh):
        keys, cnt = np.unique(q[j], axis=0, return_counts=True)
        main = keys[int(np.argmax(cnt))]
        sel = np.all(q[j] == main, axis=1)
        out[j] = target[j][sel].mean(axis=0)
    k = 9
    p = np.pad(out, ((k // 2, k // 2), (0, 0)), mode='edge')
    return np.median(sliding_window_view(p, k, axis=0), axis=-1)


def remove_watermark(bgr, box):
    """用该行自身的背景色重建最底部水印行：AI 水印像素被整块覆盖，原图其它部分不动。"""
    h, w = bgr.shape[:2]
    x0, y0 = int(box[0] * w), int(box[1] * h)
    x1, y1 = int(box[2] * w), min(h, int(box[3] * h))
    target = bgr[y0:y1, x0:x1]
    bh, bw = target.shape[:2]
    bg = np.repeat(row_colors(target)[:, None, :], bw, axis=1).astype(np.uint8)
    # 只恢复中性灰的竖边框列（黑色触手不算，避免复制出黑块）
    above = bgr[max(0, y0 - 34):max(0, y0 - 6), x0:x1]
    mx = above.max(axis=2).astype(np.int16)
    mn = above.min(axis=2).astype(np.int16)
    neutral = ((mx - mn) < 30) & (mn > 70) & (mx < 180)
    col_gray = neutral.mean(axis=0) > .68
    above_col = np.median(above, axis=0).astype(np.uint8)
    bg[:, col_gray, :] = above_col[col_gray][None, :, :]
    out = bgr.copy()
    out[y0:y1, x0:x1] = bg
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
    # 先去掉原图右下角的 AI 生成水印，再按原比例拆层
    bgr0 = remove_watermark(bgr0, WM_BOX[idx])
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


def build_home():
    """首页参考图：只去掉右下角水印，整张按原样输出。"""
    if not os.path.exists(HOME_SRC):
        print('home: 跳过（本机未找到首页参考图，使用已提交的 home.webp）')
        return
    bgr = cv2.imread(HOME_SRC, cv2.IMREAD_COLOR)
    if bgr is None:
        return
    bgr = remove_watermark(bgr, WM_BOX[0])
    out = os.path.join(ROOT, '..', 'home.webp')
    Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)).save(
        out, 'WEBP', quality=88, method=6)
    print('home.webp %dKB' % (os.path.getsize(out) // 1024))


for i, c in enumerate(CFG, 1):
    split(i, c)
build_home()
print('done')
