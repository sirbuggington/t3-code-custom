"""Show live progress updates as named steps.

Runs on the timeline after bridge_activity, using the hooks it leaves behind. If
Nightly or those hooks change, updates stay as they are.
"""
import re
import sys
from pathlib import Path

SOURCE = Path(__file__).with_name("t3-update-steps.js")
N = rb'[\w$]+'


def bridge_timeline(data: bytes) -> bytes:
    if not SOURCE.exists():
        return data

    def edit(pattern, build):
        found = list(re.finditer(pattern, out))
        if len(found) != 1:
            raise ValueError(f"{len(found)} matches for {pattern[:70].decode()}")
        match = found[0]
        return out[:match.start()] + build(match) + out[match.end():]

    out = data
    try:
        react, context = re.search(rb'\nconst T3Activity=t3MakeActivity\(\{React:(' + N + rb'),Context:(' + N + rb'),',
                                   data).groups()
        # Let read receipts refresh a quiet timeline through its normal row cache.
        out = edit(rb'=(t3UseActivityInput\([^;]+\));',
                   lambda m: b'=t3UpdateSteps.useView(%s,%s);' % (react, m[1]))
        out = edit(rb'let (' + N + rb')=(t3ActivityRows\(.{1,200}?,(' + N + rb'),' + N + rb',t3Folds,' + N
                   + rb'\));(?=return \1\.map\()',
                   lambda m: b'let %s=t3UpdateSteps.rows(%s,%s);' % m.groups())
        out = edit(rb'if\((' + N + rb')\.kind!==(' + N + rb')\.kind\|\|\1\.id!==\2\.id\|\|\1\.continuesWorkLog!==\2\.continuesWorkLog(?=\)return!1;)',
                   lambda m: m[0] + b'||%s.t3Step!==%s.t3Step' % m.groups())
        out = edit(rb'(' + N + rb')\.kind===`assistant-meta`\?`group/assistant`(?=:null)',
                   lambda m: b'%s.kind===`assistant-meta`?(%s.t3Step?`group/assistant t3-step-body t3-step-`+%s.t3Step:`group/assistant`)'
                   % ((m[1],) * 3))
        out = edit(rb'(' + N + rb')\.t3Recovery\?T3Recovery:',
                   lambda m: b'%s.t3StepHead?T3UpdateStep:' % m[1] + m[0])
        out = edit(rb't3Recovery:(' + N + rb')\.t3Recovery,', lambda m: m[0] + b't3StepHead:%s.t3StepHead,' % m[1])
        out = edit(rb'(' + N + rb')\.message\.role===`assistant`\?\(0,(' + N + rb')\.jsx\)\((' + N + rb'),\{row:\1\}\)',
                   lambda m: m[0].replace(b'(' + m[3] + b',', b'(%s.t3StepHead?T3UpdateStep.Reply:%s,' % (m[1], m[3])))
        reply = re.search(rb'T3UpdateStep\.Reply:(' + N + rb'),', out)[1]
        # The live text store and the saved message meet here, before Markdown.
        out = edit(rb'=(' + N + rb'\((' + N + rb')\.message\.streaming\?' + N + rb'\.threadRef:null,\2\.projectedItem\?\.item\.id\)\?\?\2\.message\.text)(?=,)',
                   lambda m: b'=t3UpdateSteps.text(%s,%s)' % m.groups())
        # Only keeps old marks from lingering, so it may be missing.
        out = re.sub(rb'(\.locale===' + N + rb')(\?' + N + rb'\.projection:null;if\((' + N + rb')&&' + N + rb'\(\3\.input,(' + N + rb')\)\)return \3\.rows;)',
                     lambda m: b'%s&&!t3UpdateSteps.back(%s)%s' % (m[1], m[4], m[2]), out)
    except (AttributeError, ValueError) as error:
        print(f"Chat rows changed. Updates stay ungrouped: {error}", file=sys.stderr)
        return data
    return out + b'\n' + SOURCE.read_bytes() + b'const T3UpdateStep=t3UpdateSteps.make(%s,%s,%s);\n' % (react, context, reply)
