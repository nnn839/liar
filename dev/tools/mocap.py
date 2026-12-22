# 本物の人の動き（CMU モーションキャプチャの BVH）を、LIAR のキャラの骨（18本・chars.js の P）に移して
# public/motions.js（小さなデータ）を作る。どのファイルのどのこまを使うかは mocap_clips.json。
#
# 使い方（リポジトリのルートで）：
#   1) CMU の BVH を用意する（GitHub の una-dinosauria/cmu-mocap。全部は1GBあるので、使うファイルだけ取る）
#        git clone --filter=blob:none --no-checkout https://github.com/una-dinosauria/cmu-mocap ~/mocap/cmu
#        cd ~/mocap/cmu && git checkout HEAD -- data/143/143_35.bvh ...（mocap_clips.json に出てくるファイル。フォルダは3けた）
#   2) python3 dev/tools/mocap.py ~/mocap/cmu/data [名前,名前]（名前を書くと、その動きだけ作り直す）
#
# CMU のデータは無料で、ゲームに入れてよい（データそのものを売るのはだめ）。http://mocap.cs.cmu.edu/
# The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
import sys, os, json, math
import numpy as np

HIP = 0.91            # skel.js の HIP（太ももの付け根の高さ）。体の比は本物の人と同じ
HIP_X = 0.09          # skel.js の HIP_X（股関節の左右の位置）
FPS = 30              # 書き出す1秒あたりのこま数

# ---------------- BVH を読む ----------------
def load_bvh(path):
    toks = open(path).read().split()
    i = 0
    joints = []   # {name, parent, offset, channels}
    stack = []
    while toks[i] != 'MOTION':
        t = toks[i]
        if t in ('ROOT', 'JOINT'):
            joints.append({'name': toks[i + 1], 'parent': stack[-1] if stack else -1, 'offset': None, 'ch': []})
            i += 2; continue
        if t == 'End':
            joints.append({'name': joints[stack[-1]]['name'] + '_end', 'parent': stack[-1], 'offset': None, 'ch': [], 'end': True})
            i += 2; continue
        if t == '{':
            stack.append(len(joints) - 1); i += 1; continue
        if t == '}':
            stack.pop(); i += 1; continue
        if t == 'OFFSET':
            joints[stack[-1]]['offset'] = np.array([float(x) for x in toks[i + 1:i + 4]]); i += 4; continue
        if t == 'CHANNELS':
            n = int(toks[i + 1]); joints[stack[-1]]['ch'] = toks[i + 2:i + 2 + n]; i += 2 + n; continue
        i += 1
    n = int(toks[i + 2]); dt = float(toks[i + 5])
    nch = sum(len(j['ch']) for j in joints)
    data = np.array([float(x) for x in toks[i + 6:i + 6 + n * nch]]).reshape(n, nch)
    return joints, data, dt

def rot(axis, a):
    c, s = np.cos(a), np.sin(a)
    o, z = np.ones_like(a), np.zeros_like(a)
    if axis == 'X': m = [[o, z, z], [z, c, -s], [z, s, c]]
    elif axis == 'Y': m = [[c, z, s], [z, o, z], [-s, z, c]]
    else: m = [[c, -s, z], [s, c, z], [z, z, o]]
    return np.moveaxis(np.array(m), [0, 1], [-2, -1])

def fk(joints, data):
    """各こまの関節の位置（N×J×3）と向き（N×J×3×3）"""
    n = data.shape[0]
    J = len(joints)
    pos = np.zeros((n, J, 3)); R = np.zeros((n, J, 3, 3))
    col = 0
    for j, jt in enumerate(joints):
        loc = np.tile(np.eye(3), (n, 1, 1)); tr = np.tile(jt['offset'], (n, 1))
        for c in jt['ch']:
            v = data[:, col]; col += 1
            if c.endswith('position'): tr[:, 'XYZ'.index(c[0])] = v
            else: loc = loc @ rot(c[0], np.radians(v))
        if jt['parent'] < 0:
            pos[:, j] = tr; R[:, j] = loc
        else:
            p = jt['parent']
            pos[:, j] = pos[:, p] + np.einsum('nij,nj->ni', R[:, p], jt['offset'][None, :].repeat(n, 0))
            R[:, j] = R[:, p] @ loc
    return pos, R

# ---------------- LIAR の骨（skel.js と同じ並び） ----------------
CHEST_Y, CLAV, ANKLE, WRIST, THIGH, SHIN_L = 0.24, (0.06, 0.415, -0.01), -0.42, -0.25, 0.42, 0.42
# どの動きにもかける「ぶれ」のおさえ（1＝そのまま）。動きごとに mocap_clips.json の damp_body・damp・thigh_twist で上書きできる
#  （元のままだと、鎖骨が上下し・手首がぶらぶらし・太ももがねじれて、ふにゃふにゃして見えた）
DAMP_BODY = {'roll': 0.7, 'side': 0.6, 'ch0': 0.5, 'ch1': 0.5, 'ch2': 0.6, 'h0': 0.8, 'h1': 0.8, 'h2': 0.5}
DAMP = {}
WRIST_KEEP = 0.3
THIGH_TWIST = 0.3

def M_t(x, y, z):
    m = np.eye(4); m[:3, 3] = (x, y, z); return m
def M_r(axis, a):
    m = np.eye(4); m[:3, :3] = rot(axis, np.array(a)); return m

def dec_yzx(M):
    """M = Ry(a) Rz(b) Rx(c) → (a, b, c)"""
    b = np.arcsin(np.clip(M[..., 1, 0], -1, 1))
    a = np.arctan2(-M[..., 2, 0], M[..., 0, 0])
    c = np.arctan2(-M[..., 1, 2], M[..., 1, 1])
    return a, b, c

def dec_yxz(M):
    """M = Ry(a) Rx(b) Rz(c) → (a, b, c)"""
    b = np.arcsin(np.clip(-M[..., 1, 2], -1, 1))
    c = np.arctan2(M[..., 1, 0], M[..., 1, 1])
    a = np.arctan2(M[..., 0, 2], M[..., 2, 2])
    return a, b, c

def wrap(a): return (a + np.pi) % (2 * np.pi) - np.pi

def limb_angles(d, prev):
    """手足の向き d（付け根の座標。休みの形は真下）→ (前への上げ a0, 横への開き b)。
    同じ向きになる2つの答えのうち、1つ前のこまに近い方（つながりがとぎれないように）"""
    a0 = math.asin(max(-1, min(1, d[2]))); b = math.atan2(d[0], -d[1])
    c1 = (a0, b); c2 = (math.pi - a0, wrap(b + math.pi))
    if prev is None: prev = (0.0, 0.0)
    dist = lambda c: (c[0] - prev[0]) ** 2 + wrap(c[1] - prev[1]) ** 2
    a, bb = min((c1, c2), key=dist)
    bb = prev[1] + wrap(bb - prev[1])
    return a, bb

def root_M(p):
    m = M_t(p['x'], p['y'], p['z']) @ M_t(0, HIP, 0) @ M_r('Y', p['spin']) @ M_r('Z', p['roll']) @ M_r('X', p['pitch']) @ M_t(0, -HIP, 0)
    return m

def leg_M(root, side, L):
    th = root @ M_t(HIP_X * side, HIP, 0) @ M_r('Z', L[1] * side) @ M_r('X', -L[0]) @ M_r('Y', L[3] * side)
    sh = th @ M_t(0, -THIGH, 0) @ M_r('X', L[2])
    return th, sh

def ankle_pos(root, side, L):
    th, sh = leg_M(root, side, L)
    return (sh @ np.array([0, ANKLE, 0, 1]))[:3]

def retarget(joints, data, frm=0, to=None, opts=None, neutral=None):
    from scipy.optimize import least_squares
    opts = opts or {}
    names = [j['name'] for j in joints]
    J = lambda n: names.index(n)
    pos, R = fk(joints, data)
    T0 = 0
    Rref = R[T0]
    to = to if to is not None else data.shape[0]
    idx = np.arange(frm, to)
    fps_out = opts.get('fps', FPS)
    step = opts.get('src_fps', 120) / fps_out * opts.get('speed', 1.0)
    # 120こま/秒 → 30こま/秒：少しならしてから、こまを拾う（速さを変えるときは間のこまを補う）
    k = max(1, int(round(step)))
    def smooth(a):
        if k <= 1: return a
        ker = np.ones(k) / k
        pad = np.concatenate([np.repeat(a[:1], k, 0), a, np.repeat(a[-1:], k, 0)])
        out = np.apply_along_axis(lambda v: np.convolve(v, ker, mode='same'), 0, pad)
        return out[k:-k]
    sel = np.round(np.arange(0, len(idx) - 1e-6, step)).astype(int)
    sel = sel[sel < len(idx)]
    Pp = smooth(pos[idx].reshape(len(idx), -1)).reshape(len(idx), -1, 3)[sel]
    RR = R[idx][sel]
    n = len(sel)
    dR = lambda j: RR[:, j] @ Rref[j].T
    Rp, Ra, Rc, Rh = dR(J('Hips')), dR(J('Spine')), dR(J('Spine1')), dR(J('Head'))
    fwd = Rp[:, :, 2]
    yawv = np.arctan2(fwd[:, 0], fwd[:, 2])
    if 'heading' in opts: h0 = float(opts['heading'])
    elif opts.get('end_heading'): h0 = float(yawv[-1]) + opts.get('face_add', 0)   # 最後のこまで前を向く（起き上がり）
    elif 'face_vec' in opts:
        # 前の向き：あるこまの「関節A→関節B」の向き（キックの足の向きなど）。frame は frm からの数
        ja, jb, fr = opts['face_vec']
        dv = pos[frm + fr, J(jb)] - pos[frm + fr, J(ja)]; h0 = math.atan2(dv[0], dv[2]) + opts.get('face_add', 0)
    elif opts.get('mean_heading'): h0 = float(np.angle(np.mean(np.exp(1j * yawv))))
    elif opts.get('travel_heading'):
        dv = Pp[-1, J('Hips')] - Pp[0, J('Hips')]; h0 = math.atan2(dv[0], dv[2]) + opts.get('face_add', 0)
    else: h0 = float(yawv[0])
    Ry0 = rot('Y', np.array(-h0))
    spin, roll, pitch = dec_yzx(Ry0[None] @ Rp)
    spin = np.unwrap(spin)
    if opts.get('no_spin'): spin = spin * 0
    twist, side, lean = dec_yzx(np.einsum('nji,njk->nik', Rp, Ra))
    c0, c1, c2 = dec_yzx(np.einsum('nji,njk->nik', Ra, Rc))
    hh = dec_yxz(np.einsum('nji,njk->nik', Rc, Rh))
    # 立ち姿のくせを取る（neutral：同じ人のふつうの姿勢の平均）。直した角度から体の向きを作り直し、腕・脚はその向きから測る
    #  （角度だけ直すと、胸の傾きを直したぶん腕が横に開いたり、体の前で交差したりした）
    if neutral:
        pitch = pitch - neutral['pitch']; roll = roll - neutral['roll']
        twist = twist - neutral['twist']; side = side - neutral['side']; lean = lean - neutral['lean']
        c0 = c0 - neutral['ch0']; c1 = c1 - neutral['ch1']; c2 = c2 - neutral['ch2']
        hh = (hh[0] - neutral['h0'], hh[1] - neutral['h1'], hh[2] - neutral['h2'])
    # 体のぶれをおさえる（damp_body：腰の回り・左右の傾き・胸・頭の動きを、平均のまわりで小さくする）
    #  元の人の腰・胸・首は歩くたびに大きく回ったり傾いたりしていて、防護服の大きな体だと、ふにゃふにゃして見えた。
    #  腕・脚は、小さくした体の向きから測りなおすので、手足の場所（足がつく所）は元のまま
    db = dict(DAMP_BODY); db.update(opts.get('damp_body', {}))
    def dmp(a, k):
        f = db.get(k)
        if f is None or f == 1: return a
        m = float(np.mean(a)); return m + (a - m) * f
    spin = dmp(spin, 'spin'); roll = dmp(roll, 'roll'); pitch = dmp(pitch, 'pitch')
    twist = dmp(twist, 'twist'); side = dmp(side, 'side'); lean = dmp(lean, 'lean')
    c0 = dmp(c0, 'ch0'); c1 = dmp(c1, 'ch1'); c2 = dmp(c2, 'ch2')
    hh = (dmp(hh[0], 'h0'), dmp(hh[1], 'h1'), dmp(hh[2], 'h2'))
    if neutral or db:
        Rp = rot('Y', np.array(h0)) @ rot('Y', spin) @ rot('Z', roll) @ rot('X', pitch)
        Ra = Rp @ rot('Y', twist) @ rot('Z', side) @ rot('X', lean)
        Rc = Ra @ rot('Y', c0) @ rot('Z', c1) @ rot('X', c2)
    # 大きさ：T ポーズ（こま0）の脚の長さ（腰→つま先）。床：ファイル全体でいちばん低い関節の高さ
    #  （寝ている所から始まるファイルは、こま0の T ポーズが床より下にあるので、こま0では床を決めない）
    hipRef = pos[T0, J('Hips'), 1] - min(pos[T0, J('LeftToeBase'), 1], pos[T0, J('RightToeBase'), 1])
    body = [k for k, jt in enumerate(joints) if not jt.get('end')]
    ground = float(np.percentile(pos[1:, body, 1].min(axis=1), 1))
    kk = HIP / hipRef
    # 脚の長さの比（股関節→足首）。足首のねらいはこの比でちぢめる（腰の高さの比を使うと、元の人の脚が
    #  体のわりに短いとき、まっすぐ立っていてもひざが曲がった）
    legRef = np.linalg.norm(pos[T0, J('LeftFoot')] - pos[T0, J('LeftUpLeg')])
    kleg = (THIGH - ANKLE) / legRef
    srcAnk0 = pos[T0, J('LeftFoot'), 1] - min(pos[T0, J('LeftToeBase'), 1], pos[T0, J('RightToeBase'), 1])
    hip_w = Pp[:, J('Hips')]
    hp = ((hip_w - pos[idx[0], J('Hips')][None]) * kk) @ Ry0.T
    y = (hip_w[:, 1] - ground) * kk - HIP
    x, z = hp[:, 0].copy(), hp[:, 2].copy()
    trav = np.zeros(n)
    if opts.get('loop_xz'):   # 歩き・走りの1周期：進む分を取りのぞく
        tt = np.linspace(0, 1, n)
        trav = z[0] + (z[-1] - z[0]) * tt
        x = x - (x[0] + (x[-1] - x[0]) * tt); z = z - trav
        x = x - x.mean(); zm = z.mean(); z = z - zm; trav = trav + zm
    if opts.get('no_xz'): x = x * 0; z = z * 0
    cap = opts.get('xz_cap')
    if cap: x = np.clip(x, -cap, cap); z = np.clip(z, -cap, cap)
    x += opts.get('dx', 0); z += opts.get('dz', 0); y = y + opts.get('dy', 0)
    # 足首のねらい（腰の真ん中から、体の向きの座標で）。歩き・走りは歩幅を合わせる
    stride = opts.get('stride')   # 1周期で進む長さ（モデルの長さ）。あれば足の前後をのばす
    mdist = None
    if stride:
        # 足は脚の長さの比（kleg）でちぢめるので、1周期の長さも同じ比で測る（腰の比 kk で測ると、足が少しすべっていた）
        mdist = abs(trav[-1] - trav[0]) * n / (n - 1) * (kleg / kk)
    if opts.get('loop_xz'): print('   1周期の移動（モデルの長さ）%.3f' % (abs(trav[-1] - trav[0]) * n / (n - 1)))
    out = {}
    prev = {nm: None for nm in ('ll', 'rl', 'la', 'ra')}
    prevTh = {'la': 0.0, 'ra': 0.0, 'll': 0.0, 'rl': 0.0}
    prevTw = {}
    rows = []
    Tfoot = {}
    for nm, a, b in (('ll', 'LeftFoot', 'LeftToeBase'), ('rl', 'RightFoot', 'RightToeBase')):
        d = pos[T0, J(b)] - pos[T0, J(a)]; d /= np.linalg.norm(d)
        Tfoot[nm] = math.atan2(-d[1], math.hypot(d[0], d[2]))
    Tclav = {}
    for nm, a, b in (('la', 'LeftShoulder', 'LeftArm'), ('ra', 'RightShoulder', 'RightArm')):
        d = pos[T0, J(b)] - pos[T0, J(a)]; Tclav[nm] = d / np.linalg.norm(d)
    for f in range(n):
        Fp, Fa, Fc = Rp[f], Ra[f], Rc[f]
        row = {'x': x[f], 'y': y[f], 'z': z[f], 'spin': spin[f], 'roll': roll[f], 'pitch': pitch[f],
               'twist': twist[f], 'side': side[f], 'lean': lean[f], 'ch0': c0[f], 'ch1': c1[f], 'ch2': c2[f],
               'h0': hh[0][f], 'h1': hh[1][f], 'h2': hh[2][f]}
        # 肩（鎖骨）：付け根→肩の向きが、T ポーズからどれだけ上・前へ動いたか
        clav = {}
        for nm, sd, a, b in (('la', 1, 'LeftShoulder', 'LeftArm'), ('ra', -1, 'RightShoulder', 'RightArm')):
            d = Fc.T @ ((Pp[f, J(b)] - Pp[f, J(a)]) / np.linalg.norm(Pp[f, J(b)] - Pp[f, J(a)]))
            d0 = Tclav[nm]
            e = math.atan2(d[1], abs(d[0])) - math.atan2(d0[1], abs(d0[0]))
            fw = math.atan2(d[2], abs(d[0])) - math.atan2(d0[2], abs(d0[0]))
            if neutral: e -= neutral['lc0' if sd > 0 else 'rc0']; fw -= neutral['lc1' if sd > 0 else 'rc1']
            e = max(-0.25, min(0.6, e)); fw = max(-0.45, min(0.45, fw))
            # 鎖骨（肩の上下・前後）はふつう使わない（clav：true の動きだけ）。元の人の肩の測り方がずれていて、
            #  片方の肩だけ下がって後ろへ引け、腕が左右ちがう形になっていた。腕は胸から直接測る
            if not opts.get('clav'): e, fw = 0.0, 0.0
            clav[nm] = (e, fw)
            row[('lc' if sd > 0 else 'rc') + '0'] = e; row[('lc' if sd > 0 else 'rc') + '1'] = fw
        # 腕：肩（鎖骨）の座標で、上腕・前腕の向き → 角度とひねり。手首
        for nm, sd, a, b, c, hnd in (('la', 1, 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandIndex1'), ('ra', -1, 'RightArm', 'RightForeArm', 'RightHand', 'RightHandIndex1')):
            e, fw = clav[nm]
            Fcl = Fc @ rot('Z', np.array(e * sd)) @ rot('Y', np.array(-fw * sd))
            d1 = Pp[f, J(b)] - Pp[f, J(a)]; d1 /= np.linalg.norm(d1)
            d2 = Pp[f, J(c)] - Pp[f, J(b)]; d2 /= np.linalg.norm(d2)
            l1 = Fcl.T @ d1; l2 = Fcl.T @ d2
            a0, bb = limb_angles(l1, prev[nm]); prev[nm] = (a0, bb)
            U = rot('Z', np.array(bb)) @ rot('X', np.array(-a0))
            s2 = U.T @ l2
            bend = math.atan2(math.hypot(s2[0], s2[2]), -s2[1])
            th = math.atan2(s2[0], s2[2])
            w = min(1.0, max(0.0, (math.sin(bend) - 0.08) / 0.25))
            th = prevTh[nm] + wrap(th - prevTh[nm]) * w
            prevTh[nm] = th
            row[nm + '0'], row[nm + '1'], row[nm + '2'], row[nm + '3'] = a0, bb * sd, bend, th * sd
            # 手首：前腕の座標で、手（指の付け根）の向き
            Ffo = Fcl @ U @ rot('Y', np.array(th)) @ rot('X', np.array(-bend))
            # 手のひらの向き（前腕のまわりのひねり）：元の人の手のひら（T ポーズで下向き）を、前腕の座標で見る。
            #  LIAR の手袋はひねり0で手のひらが後ろ向き（-z）。立った人の手のひらが太ももを向くように、ここから角度を出す
            #  （前は手のひらの向きを使わず、歩くと手の甲が前を向いていた）
            nrm = (RR[f, J(c)] @ Rref[J(c)].T) @ np.array([0.0, -1.0, 0.0])
            nl = Ffo.T @ nrm
            pk = ('lh' if sd > 0 else 'rh') + '2'
            if math.hypot(nl[0], nl[2]) > 0.25:
                tw = math.atan2(-nl[0], -nl[2])
                pv = prevTw.get(pk)
                if pv is not None: tw = pv + wrap(tw - pv)
                prevTw[pk] = tw
            else: tw = prevTw.get(pk, 0.0)
            row[pk] = tw * sd
            Ffo = Ffo @ rot('Y', np.array(tw))
            dh = Pp[f, J(hnd)] - Pp[f, J(c)]; dh /= np.linalg.norm(dh)
            hl = Ffo.T @ dh
            hb = math.asin(max(-1, min(1, hl[0]))); h0w = math.atan2(hl[2], -hl[1])
            hk = opts.get('wrist', 0.6)
            row[('lh' if sd > 0 else 'rh') + '0'] = max(-1.1, min(1.1, h0w * hk)); row[('lh' if sd > 0 else 'rh') + '1'] = max(-0.6, min(0.6, hb * sd * hk))
        # 脚：まず向きから、つぎに足首の場所に合わせる（体の大きさ・脚の長さの比がちがっても、足がすべらない・浮かないように）
        if 'set_y' in opts: row['y'] = opts['set_y']
        rootM = root_M(row)
        # 脚：まず両脚の「股関節→足首」のねらい（股関節からの向き）を出す
        legs = []
        for nm, sd, a, b, c in (('ll', 1, 'LeftUpLeg', 'LeftLeg', 'LeftFoot'), ('rl', -1, 'RightUpLeg', 'RightLeg', 'RightFoot')):
            d1 = Pp[f, J(b)] - Pp[f, J(a)]; d1 /= np.linalg.norm(d1)
            d2 = Pp[f, J(c)] - Pp[f, J(b)]; d2 /= np.linalg.norm(d2)
            l1 = Fp.T @ d1; l2 = Fp.T @ d2
            a0, bb = limb_angles(l1, prev[nm]); prev[nm] = (a0, bb)
            U = rot('Z', np.array(bb)) @ rot('X', np.array(-a0))
            s2 = U.T @ l2
            knee = math.atan2(math.hypot(s2[0], s2[2]), -s2[1])
            thk = math.atan2(-s2[0], -s2[2])
            w = min(1.0, max(0.0, (math.sin(knee) - 0.1) / 0.3))
            th = prevTh[nm] + wrap(thk - prevTh[nm]) * w
            th = max(-0.9, min(0.9, th)); prevTh[nm] = th
            L = [a0, bb * sd, knee, th * sd * opts.get('thigh_twist', THIGH_TWIST)]
            # 足首のねらい：本物の「股関節→足首」の向きと長さ（脚の比でちぢめる）を、LIAR の股関節から（足の開きが体の幅に合う）
            rel = ((Pp[f, J(c)] - Pp[f, J(a)]) * kleg) @ Ry0.T
            hipj = (rootM @ np.array([HIP_X * sd, HIP, 0, 1]))[:3]
            tgt = hipj + rel
            tgt[0] += 0.015 * sd   # 服が太いぶん、ほんの少し外へ
            if 'foot_min_x' in opts:
                # 足が体のまん中の線をこえて反対側へ入らないように（元の人は一本の線の上を歩くくせがあり、足が交差して見えた）
                cx = row['x']
                if (tgt[0] - cx) * sd < opts['foot_min_x']: tgt[0] = cx + opts['foot_min_x'] * sd
            if 'set_y' in opts:
                # 腰の高さを決めたとき：足首の高さは床から（元の人の足首の床からの高さを、脚の比でちぢめる）
                tgt[1] = (HIP - THIGH + ANKLE) + max(0.0, (Pp[f, J(c), 1] - ground) - srcAnk0) * kleg
            if stride and mdist:
                # 歩幅：足の前後の位置を、ゲームの1周期の長さに合わせてのばす（股関節の真下を中心に）
                tgt[2] = hipj[2] + rel[2] * (stride / mdist)
            legs.append([nm, sd, c, L, tgt - hipj])
        if opts.get('floor') == 'plant':
            # 足がいつも床につく動き：低い方の足（体重がのっている足）を床の高さに置き、そこへ脚が届くように腰を下げる
            #  （歩幅をのばすと、脚がとどかずに足が浮き、腰の位置だけ下げると足がすべっていた）
            stand = HIP - THIGH + ANKLE; Lmax = (THIGH - ANKLE) * 0.999
            low = min(legs, key=lambda g: g[4][1])
            dxz = math.hypot(low[4][0], low[4][2])
            hj = (rootM @ np.array([HIP_X * low[1], HIP, 0, 1]))[:3]
            want = min(stand - low[4][1], stand + math.sqrt(max(0.0, Lmax * Lmax - dxz * dxz)))
            if 'stance_k' in opts:
                # 体重ののった脚を、ほぼまっすぐに（元の人がひざを曲げて歩くくせがあり、ぐにゃっとして見えた）
                want = stand + math.sqrt(max(0.0, (Lmax * opts['stance_k']) ** 2 - dxz * dxz))
            if 'max_drop' in opts:
                # 歩幅が大きいとき、腰を下げすぎない（上下にはずみすぎないように。足が届かない分は少しすべる）
                want = max(want, stand + Lmax * opts.get('stance_k', 1.0) - opts['max_drop'])
            feet = legs if opts.get('both_feet') else [low]
            if opts.get('both_feet'):
                # 立つ：両足とも床に置き、両方の脚が（ほぼまっすぐで）届く高さに腰を置く（元の人はひざを少し曲げて立っていた）
                k = opts.get('stance_k', 1.0)
                want = min(stand + math.sqrt(max(0.0, (Lmax * k) ** 2 - math.hypot(g[4][0], g[4][2]) ** 2)) for g in legs)
            row['y'] += want - hj[1]
            rootM = root_M(row)
            for g in feet:
                g[4] = g[4].copy(); g[4][1] = stand - (rootM @ np.array([HIP_X * g[1], HIP, 0, 1]))[1]
        for nm, sd, c, L, rv in legs:
            hipj = (rootM @ np.array([HIP_X * sd, HIP, 0, 1]))[:3]
            tgt = hipj + rv
            def resid(v):
                LL = [v[0], v[1], v[2], L[3]]
                return np.concatenate([(ankle_pos(rootM, sd, LL) - tgt) * 10, [(v[0] - L[0]) * 0.05, (v[1] - L[1]) * 0.2]])
            lo, hi = [-2.6, -1.2, 0], [2.8, 1.6, 2.7]
            g0 = [min(hi[i] - 0.01, max(lo[i] + 0.01, [wrap(L[0]), L[1], L[2]][i])) for i in range(3)]
            sol = least_squares(resid, g0, bounds=(lo, hi))
            L = [float(sol.x[0]), float(sol.x[1]), float(sol.x[2]), L[3]]
            row[nm + '0'], row[nm + '1'], row[nm + '2'], row[nm + '3'] = L
            # 足首：すねの座標で、足（つま先）の上下。T ポーズの角度との差
            th_, sh_ = leg_M(rootM, sd, L)
            dft = Pp[f, J('LeftToeBase' if sd > 0 else 'RightToeBase')] - Pp[f, J(c)]; dft /= np.linalg.norm(dft)
            dft = Ry0 @ dft
            fl = sh_[:3, :3].T @ dft
            ang = math.atan2(-fl[1], math.hypot(fl[0], fl[2])) - Tfoot[nm]
            tilt = math.asin(max(-1, min(1, fl[0]))) * sd
            row[('lf' if sd > 0 else 'rf') + '0'] = max(-0.9, min(1.2, ang)); row[('lf' if sd > 0 else 'rf') + '1'] = max(-0.35, min(0.35, tilt * 0.5))
        rows.append(row)
    ch = {k2: np.array([r[k2] for r in rows]) for k2 in rows[0]}
    # 床：こまごとに、低い方の足首の高さを、元の人の低い方の足首の高さ（床から。脚の長さの比でちぢめる）に合わせる
    #  （腰の高さから決めると、元の人と脚・くつの長さの比がちがうぶん、ついている足が浮いたり、めりこんだりした）
    if opts.get('floor', True) and 'set_y' not in opts:
        stand = HIP - THIGH + ANKLE   # LIAR が立った時の足首の高さ（0.07）
        srcAnk = pos[T0, J('LeftFoot'), 1] - min(pos[T0, J('LeftToeBase'), 1], pos[T0, J('RightToeBase'), 1])
        fix = []
        for f, r in enumerate(rows):
            rm = root_M(r)
            low = min(ankle_pos(rm, 1, [r['ll0'], r['ll1'], r['ll2'], r['ll3']])[1], ankle_pos(rm, -1, [r['rl0'], r['rl1'], r['rl2'], r['rl3']])[1])
            lowSrc = min(Pp[f, J('LeftFoot'), 1], Pp[f, J('RightFoot'), 1]) - ground
            # plant：いつもどちらかの足が床についている動き（歩く・立つ）は、低い方の足首をいつも床の高さに（足が浮いて見えないように）
            fix.append(stand - low if opts.get('floor') == 'plant' else stand + max(0.0, lowSrc - srcAnk) * kleg - low)
        ch['y'] = ch['y'] + np.array(fix)
    # ジャンプ：空中（ballistic の秒の間）は、腰の上下を取りのぞく（高さはゲームの重力の計算で決まる）
    if 'ballistic' in opts:
        a, b = [int(round(v * fps_out / opts.get('speed', 1.0))) for v in opts['ballistic']]
        b = min(b, n - 1)
        ch['y'][a:b + 1] = np.linspace(ch['y'][a], ch['y'][b], b - a + 1)
    for nm in ('spin', 'roll', 'pitch', 'twist', 'side', 'lean', 'ch0', 'ch1', 'ch2', 'h0', 'h1', 'h2', 'la1', 'ra1', 'la3', 'ra3', 'll1', 'rl1', 'lh2', 'rh2'):
        ch[nm] = np.unwrap(ch[nm])
    for nm in opts.get('zero', []): ch[nm] = ch[nm] - ch[nm][0]
    # 手首は 0 のまわりで小さく、±0.35 まで（元の人の手首は横に曲がったままで、手がだらんと反って見えた）
    wk = opts.get('wrist_keep', WRIST_KEEP)
    for nm in ('lh0', 'lh1', 'rh0', 'rh1'): ch[nm] = np.clip(ch[nm] * wk, -0.35, 0.35)
    # 0 のまわりで小さく（zero_damp：腕のねじれなど。歩く・立つ時は手のひらが太ももを向くように）
    for nm, f in opts.get('zero_damp', {}).items(): ch[nm] = ch[nm] * f
    # 小さくする（damp：細かい動き。平均のまわりで）
    dp = dict(DAMP); dp.update(opts.get('damp', {}))
    for nm, f in dp.items():
        if f != 1 and nm in ch: m = float(ch[nm].mean()); ch[nm] = m + (ch[nm] - m) * f
    # 左右を入れかえる（左足のキックを右足に、など）
    if opts.get('mirror'):
        for a, b in (('ll', 'rl'), ('la', 'ra'), ('lc', 'rc'), ('lf', 'rf'), ('lh', 'rh')):
            for i in range(4):
                if a + str(i) in ch: ch[a + str(i)], ch[b + str(i)] = ch[b + str(i)], ch[a + str(i)]
        for nm in ('x', 'spin', 'roll', 'twist', 'side', 'ch0', 'ch1', 'h0', 'h2'): ch[nm] = -ch[nm]
    # 決まった値にする（座った高さなど）
    for nm, v in opts.get('set', {}).items(): ch[nm] = ch[nm] * 0 + v
    # 左右のくせ（頭がいつも左を向いているなど）を取る：平均を0に（歩き・走り）
    for nm in opts.get('center', []): ch[nm] = ch[nm] - ch[nm].mean()
    return ch, n

CH = ['x', 'y', 'z', 'spin', 'roll', 'pitch', 'twist', 'side', 'lean', 'ch0', 'ch1', 'ch2', 'h0', 'h1', 'h2',
      'll0', 'll1', 'll2', 'll3', 'rl0', 'rl1', 'rl2', 'rl3', 'la0', 'la1', 'la2', 'la3', 'ra0', 'ra1', 'ra2', 'ra3',
      'lc0', 'lc1', 'rc0', 'rc1', 'lf0', 'lf1', 'rf0', 'rf1', 'lh0', 'lh1', 'rh0', 'rh1', 'lh2', 'rh2']
SCALE = {'x': 3000, 'y': 3000, 'z': 3000, 'spin': 300}

# 左右の対になるチャンネル（左右で同じ向きの値）と、左右で逆になるチャンネル（体の横向きの動き）
PAIRS = [(a + str(i), b + str(i)) for a, b, m in (('ll', 'rl', 4), ('la', 'ra', 4), ('lf', 'rf', 2), ('lh', 'rh', 3), ('lc', 'rc', 2)) for i in range(m)]
ANTI = ['x', 'spin', 'roll', 'twist', 'side', 'ch0', 'ch1', 'h0', 'h2']

def cyc_shift(a, half):
    """くり返す動き（最後のこま＝最初のこま）を、半周期ずらした値"""
    P = len(a) - 1
    idx = (np.arange(len(a)) + half) % P
    i0 = np.floor(idx).astype(int); u = idx - i0
    return a[i0] * (1 - u) + a[(i0 + 1) % P] * u

def symmetrize(ch, n):
    """歩き・走りを左右対称に：左の脚・腕の動きと、半周期ずらした右の動きを平均して、両方に使う。
    体の横の動き（腰の左右・ひねりなど）は半周期で反対、前後・上下の動きは半周期で同じになるようにする
    （元の人の左右のくせ：片方の腕だけ後ろ・片方の手のひらだけ外向き、などをなくす）"""
    half = (n - 1) / 2
    out = dict(ch)
    for l, r in PAIRS:
        L = (ch[l] + cyc_shift(ch[r], half)) / 2
        out[l] = L; out[r] = cyc_shift(L, half)
    for k in ANTI: out[k] = (ch[k] - cyc_shift(ch[k], half)) / 2
    for k in ('y', 'z', 'pitch', 'lean', 'ch2', 'h1'): out[k] = (ch[k] + cyc_shift(ch[k], half)) / 2
    return out

def anatomy(ch):
    """人の体で曲がる範囲に入れる（ひじ・ひざの逆まがり、足首・股関節・肩・首・胸の曲がりすぎをなくす）"""
    lim = {'la2': (0.03, 2.7), 'ra2': (0.03, 2.7), 'll2': (0.0, 2.65), 'rl2': (0.0, 2.65),
           'lf0': (-0.85, 1.0), 'rf0': (-0.85, 1.0), 'll1': (-0.3, 9), 'rl1': (-0.3, 9), 'll0': (-0.6, 9), 'rl0': (-0.6, 9),
           'la0': (-1.0, 9), 'ra0': (-1.0, 9), 'la3': (-1.5, 1.5), 'ra3': (-1.5, 1.5),
           'h0': (-1.4, 1.4), 'h1': (-0.9, 0.9), 'h2': (-0.6, 0.6), 'ch0': (-0.5, 0.5), 'ch1': (-0.5, 0.5), 'ch2': (-0.5, 0.7)}
    for k, (lo, hi) in lim.items(): ch[k] = np.clip(ch[k], lo, hi)
    for k in ('lh2', 'rh2'):
        a = ch[k]
        # 手のひらのひねりは、手のひらが後ろ（0）〜前（3）まで。外れたら近い方へ（2πずれた値はもどす）
        a = (a + 1.7) % (2 * np.pi) - 1.7
        ch[k] = np.clip(a, -0.4, 3.0)
    return ch

def finish(ch, n, c):
    """仕上げ（mocap_clips.json の opts）：symmetric・set_mean（平均をその値に）・post_damp（平均のまわりで小さく）、最後に関節の範囲"""
    o = c.get('opts', {})
    if c.get('loop') and o.get('symmetric'): ch = symmetrize(ch, n)
    m = slice(0, n - 1) if c.get('loop') else slice(0, n)
    # 骨盤と肩の回り（歩き・走り）：pelvis_yaw＝骨盤が左右に回る大きさ、thorax_yaw＝肩が骨盤と反対に回る大きさ（どちらもラジアン、世界の向きで）。
    # 男の人の歩き方は、腰より肩がよく回る（腰だけが回ると、腰を振って歩くように見えて女性っぽくなる）
    if 'pelvis_yaw' in o or 'thorax_yaw' in o:
        sp = ch['spin'] - float(ch['spin'][m].mean())
        amp = max(1e-6, float(np.abs(sp[m]).max()))
        wave = sp / amp
        spin = wave * o.get('pelvis_yaw', amp)
        ch['spin'] = spin
        # 肩の回りは、おなか（twist）に4割・胸（ch0）に6割（胸から上がよく回り、腰のくびれでねじれないように）
        th = wave * o.get('thorax_yaw', 0.0)
        ch['twist'] = -spin - th * 0.4
        ch['ch0'] = ch['ch0'] - float(ch['ch0'][m].mean()) - th * 0.6
    # 骨盤の左右の傾き（腰が上下に揺れる大きさ）
    if 'pelvis_roll' in o:
        r = ch['roll'] - float(ch['roll'][m].mean())
        ch['roll'] = r / max(1e-6, float(np.abs(r[m]).max())) * o['pelvis_roll']
    for k, v in o.get('set_mean', {}).items(): ch[k] = ch[k] - float(ch[k][m].mean()) + v
    for k, f in o.get('post_damp', {}).items():
        mu = float(ch[k][m].mean()); ch[k] = mu + (ch[k] - mu) * f
    ch = anatomy(ch)
    # 腰の上下（走り）：上下の揺れを bob_k 倍に（足を床にとめる foot_lock で、脚の曲がりが合わせて変わる）
    if 'bob_k' in o:
        mu = float(ch['y'][m].mean()); ch['y'] = mu + (ch['y'] - mu) * o['bob_k']
    if o.get('foot_lock'): ch = foot_lock(ch, n, o)
    return ch

def foot_lock(ch, n, o):
    """床についている足を、床にとめる（歩き）。
    ・横（x）：足はいつも同じ横の位置に（体の揺れを小さくしたぶん、ついている足が内へすべって見えた）
    ・前後（z）：ついている間は、ゲームで1周期に進む長さ（stride）のぶん、きっちり後ろへ動かす（床の上ですべらない）
    ・脚が届かない所（ついたばかり・けり出す前）は、足首を上げて、けり出す前はつま先・ついたばかりはかかとで床に立つ
    宙にある間は、前後・上下のずれを、はじめと終わりのずれの間でなめらかにつなぐ"""
    from scipy.optimize import least_squares
    stand = HIP - THIGH + ANKLE; Lmax = (THIGH - ANKLE) * 0.999
    TOE, HEEL = 0.13, 0.05                    # 足首から、つま先のつけ根・かかとまで（長靴の形）
    L = n - 1                                  # くり返しの1周期のこま数（最後のこま＝最初のこま）
    vz = o['stride'] / L                       # 1こまで体が進む長さ（モデルの長さ）
    rows = [{k: float(ch[k][f]) for k in ch} for f in range(n)]
    for nm, sd in (('ll', 1), ('rl', -1)):
        fkey = ('lf' if sd > 0 else 'rf')
        P = np.array([ankle_pos(root_M(r), sd, [r[nm + '0'], r[nm + '1'], r[nm + '2'], r[nm + '3']]) for r in rows])
        low = P[:L, 1] < P[:L, 1].min() + o.get('lock_h', 0.012)
        tx = o['foot_x'] * sd if 'foot_x' in o else float(np.mean([P[f, 0] - rows[f]['x'] for f in range(L) if low[f]]))
        # ついている間（くり返しなので、終わりとはじめはつながる）
        st = [f for f in range(L) if low[f]]
        s0 = next(f for f in range(L) if low[f] and not low[(f - 1) % L])
        seg = []; f = s0
        while low[f % L]: seg.append(f); f += 1
        k = len(seg); zm = float(np.mean([P[g % L, 2] for g in seg]))
        tgt = {}
        for i, g in enumerate(seg):
            z = zm + ((k - 1) / 2 - i) * vz
            tgt[g % L] = z
        # 届く高さ：股関節から脚の長さまで。届かなければ足首を上げる
        pitch = {}
        new = {}
        for g, z in tgt.items():
            r = rows[g]; rm = root_M(r)
            hj = (rm @ np.array([HIP_X * sd, HIP, 0, 1]))[:3]
            d = math.hypot(tx + r['x'] - hj[0], z - hj[2])
            y = max(stand, hj[1] - math.sqrt(max(0.0, Lmax * Lmax - d * d)))
            h = y - stand
            th = math.asin(min(0.9, h / TOE)) if z < hj[2] else -math.asin(min(0.9, h / HEEL))   # ＋でつま先が下
            new[g] = np.array([r['x'] + tx, y, z]); pitch[g] = th
        # 宙にある間：はじめ（けり出し）と終わり（つく前）のずれを、なめらかにつなぐ
        e0 = seg[-1] % L; e1 = seg[0] % L
        dA = new[e0] - P[e0]; dB = new[e1] - P[e1]
        sw = [(e0 + j) % L for j in range(1, L - k + 1)]
        for j, g in enumerate(sw):
            u = (j + 1) / (len(sw) + 1); u = u * u * (3 - 2 * u)
            q = P[g] + dA * (1 - u) + dB * u; q[0] = rows[g]['x'] + tx
            new[g] = q
        for g in range(L):
            r = rows[g]; rm = root_M(r); T = new[g]; L3 = r[nm + '3']
            def resid(v):
                return np.concatenate([(ankle_pos(rm, sd, [v[0], v[1], v[2], L3]) - T) * 10, [(v[0] - r[nm + '0']) * 0.05]])
            g0 = [r[nm + '0'], r[nm + '1'], max(0.001, r[nm + '2'])]
            sol = least_squares(resid, g0, bounds=([-2.6, -1.2, 0], [2.8, 1.6, 2.7]))
            old1 = r[nm + '1']
            r[nm + '0'], r[nm + '1'], r[nm + '2'] = [float(v) for v in sol.x]
            r[fkey + '1'] = r[fkey + '1'] - (r[nm + '1'] - old1)   # 足の裏が横に傾かないように
            if g in pitch:
                # 足の向き：床にべったり（足首を上げたときは、つま先かかかとで立つ角度）
                th_, sh_ = leg_M(rm, sd, [r[nm + '0'], r[nm + '1'], r[nm + '2'], L3])
                Rs = sh_[:3, :3]
                cur = Rs @ (rot('X', np.array(r[fkey + '0'])) @ np.array([0, 0, 1.0]))
                yaw = math.atan2(cur[0], cur[2]); want = np.array([math.sin(yaw) * math.cos(pitch[g]), -math.sin(pitch[g]), math.cos(yaw) * math.cos(pitch[g])])
                v = Rs.T @ want
                r[fkey + '0'] = math.atan2(-v[1], v[2])
        # 宙にある間の足首の角度も、前後のこまの間でなめらかに
        a0 = rows[e0][fkey + '0']; a1 = rows[e1][fkey + '0']
        b0 = float(ch[fkey + '0'][e0]); b1 = float(ch[fkey + '0'][e1])
        for j, g in enumerate(sw):
            u = (j + 1) / (len(sw) + 1); u = u * u * (3 - 2 * u)
            rows[g][fkey + '0'] = float(ch[fkey + '0'][g]) + (a0 - b0) * (1 - u) + (a1 - b1) * u
    for k in ch: rows[n - 1][k] = rows[0][k] if k != 'spin' else rows[n - 1][k]
    out = {k: np.array([r[k] for r in rows]) for k in ch}
    return out

def make_loop(ch, n, blend=6):
    """1周期の終わりとはじめをなめらかにつなぐ（終わりの数こまを、はじめに向けて少しずつ寄せる）"""
    for k in CH:
        a = ch[k]
        d = a[0] - a[-1]
        if k in ('spin',): continue
        ramp = np.linspace(0, 1, n)
        ch[k] = a + d * ramp   # 全体を少しずつ傾けて、終わり＝はじめにする
    return ch

def pack(ch, n):
    """整数にして、こまごとの差（1つ前のこまからの変化）を並べる（gzip でよく縮む）。チャンネルごとに n こずつ"""
    out = []
    for k in CH:
        s = SCALE.get(k, 1000)
        a = np.round(ch[k] * s).astype(np.int64)
        out.extend(np.diff(a, prepend=0).tolist())
    return out

# ---------------- 使う動き ----------------
# file：BVH（CMU の番号）、frm/to：使うこま（120こま/秒）、loop：くり返す（歩き・走り・待つ）
CLIPS = json.load(open(os.path.join(os.path.dirname(__file__), 'mocap_clips.json')))

NEUTRAL = {}
# 平均を「まっすぐ」とする角度（体の傾き・胸・頭・肩）。左右の向き（ひねり・頭の左右）も
NEUTRAL_CH = ['pitch', 'roll', 'lean', 'side', 'twist', 'ch0', 'ch1', 'ch2', 'h0', 'h1', 'h2', 'lc0', 'lc1', 'rc0', 'rc1']

def main():
    root = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else '~/mocap/cmu/data')
    only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    outp = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'motions.js')
    old = {}
    if only and os.path.exists(outp):
        txt = open(outp).read()
        mk = 'export const MOTIONS = '
        old = json.loads(txt[txt.index(mk) + len(mk):txt.rindex('}') + 1])
    res = dict(old)
    for name, c in CLIPS.items():
        if (name.startswith('_') and not (only and name in only)) or (only and name not in only): continue
        sub = c['file'].split('_')[0].zfill(3)
        path = os.path.join(root, sub, c['file'] + '.bvh')
        joints, data, dt = load_bvh(path)
        opts = dict(c.get('opts', {})); opts['src_fps'] = 1 / dt
        # 立ち姿の「くせ」を取る：同じ人がふつうに歩いている（立っている）ところの平均の姿勢を「まっすぐ」とする
        #  （T ポーズの頭・胸・肩の向きが人によって少しずれていて、そのままだと下を向いた・猫背の姿勢になった）
        # 何も書いていなければ：くり返す動きは自分の平均、ほかは同じファイルのはじめ（立っている0.3秒）
        nt = None if c.get('neutral') is False else c.get('neutral') or ({'file': c['file'], 'frm': c.get('frm', 1), 'to': c.get('to')} if c.get('loop') else {'file': c['file'], 'frm': 2, 'to': 40})
        if nt:
            key = (nt['file'], nt.get('frm', 1), nt.get('to'))
            if key not in NEUTRAL:
                sub2 = nt['file'].split('_')[0].zfill(3)
                j2, d2, dt2 = load_bvh(os.path.join(root, sub2, nt['file'] + '.bvh'))
                o2 = {'src_fps': 1 / dt2, 'travel_heading': True}
                c2, _ = retarget(j2, d2, nt.get('frm', 1), nt.get('to'), o2)
                NEUTRAL[key] = {k: float(np.mean(c2[k])) for k in NEUTRAL_CH}
        ch, n = retarget(joints, data, c.get('frm', 1), c.get('to'), opts, NEUTRAL[key] if nt else None)
        for k, v in c.get('add', {}).items(): ch[k] = ch[k] + v
        if c.get('loop'): ch = make_loop(ch, n)
        ch = finish(ch, n, c)
        res[name] = {'n': n, 'loop': bool(c.get('loop')), 'd': pack(ch, n)}
        if opts.get('fps'): res[name]['fps'] = opts['fps']
        print(name, c['file'], n, 'frames', round(n / FPS, 2), 's')
    with open(outp, 'w') as f:
        f.write('// 本物の人の動き（CMU モーションキャプチャ）を LIAR の骨に移したもの。dev/tools/mocap.py が作る。手で編集しない\n')
        f.write('// The data used in this project was obtained from mocap.cs.cmu.edu (NSF EIA-0196217).\n')
        f.write('export const MOTION_FPS = %d;\nexport const MOTION_CH = %s;\nexport const MOTION_SCALE = %s;\n' % (FPS, json.dumps(CH), json.dumps(SCALE)))
        f.write('export const MOTIONS = ' + json.dumps(res, separators=(',', ':')) + ';\n')
    print('wrote', outp, os.path.getsize(outp), 'bytes')

if __name__ == '__main__':
    main()
