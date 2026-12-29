#!/bin/bash
# Install the pinned Apple Silicon engine outside the frontend and its sync directory.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
root="$HOME/.t3/tools/t3-caramel"
mkdir -p "$root"
cd "$root"
base=https://huggingface.co/naklecha/caramel-2/resolve/c9d3330b16626cbbf49339387c67386326aed792
for file in caramel.py requirements.txt config.json tokenizer.json voices.safetensors vocoder.safetensors model.safetensors LICENSE NOTICE; do
    if [[ ! -f "$file" ]]; then
        curl -fsSL --retry 2 "$base/$file" -o "$file.part"
        mv "$file.part" "$file"
    fi
done
shasum -a 256 -c <<'SUM'
d9950fcaf615df64dcf381fb87fc3a3ec9d662c6e0141121a87ee43009bae47b  caramel.py
9c2a0dd8b9e11615299a85843f0fbffb88bb5ef3b3fba2925e83b3fb5b1fb9fb  requirements.txt
8e1d5c0363d9cc824d7ac4030c7e67234c4a518566d9ad15b9275b634d2b937e  config.json
f8984687e4a92a3503d521396d454b7d68e9fdaab2a0288eb3536c7c1aa4bc20  tokenizer.json
8b450164f911c252e4bf3c6814acc4baf7c1c77d9c991fa0c129da07a87ff08a  model.safetensors
ca9f684d651c06ce388a091300afac81675102c10a11b39f4454adc721fe1e73  vocoder.safetensors
d7d9b56e15e1a2be6a4200cfae415a86f3c91ef6122a85a1a35ff747dd6f76f1  voices.safetensors
SUM
if [[ ! -x .venv/bin/python ]]; then uv venv --python 3.12 .venv; fi
# Keep the checked upstream file intact. MLX changes the entire noise sequence
# when its shape changes. Keep the opening consistent for each seed,
# whether the passage is streamed or generated as part of a batch.
.venv/bin/python -I - <<'PATCH'
from pathlib import Path
source = Path("caramel.py").read_text()
draw = "mx.random.normal((cap, 1, self.patch_size, self.feat_dim), dtype=mx.bfloat16)"
assert source.count(draw) == 2
helper = """    def _t3_noise(self, cap):
        # Modified for T3. Keep the same initial 21.76 seconds across lengths.
        def draw(n):
            return mx.random.normal((n, 1, self.patch_size, self.feat_dim), dtype=mx.bfloat16)
        noise = draw(136)
        if cap > 136:
            return mx.concatenate([noise, draw(cap - 136)])
        return noise[:cap]

"""
start = source.index("    def _patches(")
source = source[:start] + helper + source[start:].replace(draw, "self._t3_noise(cap)")
# Use float32 ODE accumulation inside the flow loop (free precision upgrade, cleaner sibilants/cadence).
old_flow = """                pos_v, neg_v = vel[:b], vel[b:]
                pf, nf = pos_v.astype(mx.float32).reshape(b, -1), neg_v.astype(mx.float32).reshape(b, -1)
                st = (mx.sum(pf * nf, axis=1, keepdims=True) / (mx.sum(nf * nf, axis=1, keepdims=True) + 1e-8))
                base = neg_v * st.reshape(b, 1, 1).astype(pos_v.dtype)
                guided = base + (w_s * (pos_v - base).astype(mx.float32)).astype(pos_v.dtype)
                return x - dt_s.astype(x.dtype) * guided"""
new_flow = """                pos_v, neg_v = vel[:b].astype(mx.float32), vel[b:].astype(mx.float32)
                pf, nf = pos_v.reshape(b, -1), neg_v.reshape(b, -1)
                st = (mx.sum(pf * nf, axis=1, keepdims=True) / (mx.sum(nf * nf, axis=1, keepdims=True) + 1e-8))
                base = neg_v * st.reshape(b, 1, 1)
                guided = base + w_s * (pos_v - base)
                return x.astype(mx.float32) - dt_s * guided"""
assert source.count(old_flow) == 1
source = source.replace(old_flow, new_flow)
old_vel = "vel = est.velocity(x, both_mu, t_emb, both_cond)"
assert source.count(old_vel) == 1
source = source.replace(old_vel, "vel = est.velocity(x.astype(mx.bfloat16), both_mu, t_emb, both_cond)")
old_x = "            x = noise[i]\n"
assert source.count(old_x) == 2
source = source.replace(old_x, "            x = noise[i].astype(mx.float32)\n")
old_pred = "            pred = x\n"
assert source.count(old_pred) == 2
source = source.replace(old_pred, "            pred = x.astype(mx.bfloat16)\n")
# Ear-verified per-voice seed pools (slot 0 matches the streaming Take-0 seed).
seed = "mx.random.seed(int(seed) + k)"
assert source.count(seed) == 1
source = source.replace(seed, "mx.random.seed((303, 101, 703, 202)[k] if voice == 'caramel-2-female' else (703, 101, 404, 700)[k])")
Path("caramel_t3.py.tmp").write_text(source)
Path("caramel_t3.py.tmp").replace("caramel_t3.py")
PATCH
uv pip install --python .venv/bin/python -r requirements.txt num2words==0.5.14
.venv/bin/python -I "$here/t3-caramel.py" --install
