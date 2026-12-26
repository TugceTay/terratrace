"""Compare the two crosswalks using only the cells touched by class 90."""
import base64
import gzip
import json
import sys
from pathlib import Path
import tempfile

import numpy as np
import prepare

if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    baseline = root / 'dist' / 'uyum'
    if len(sys.argv) != 2:
        raise SystemExit('python3 sulak.py <WorldCover COG directory>')
    data = {}
    with tempfile.TemporaryDirectory() as target:
        # All other aggregation rules and masks are identical.
        sys.argv[1:] = ['--cogs', sys.argv[1], '--out', target]
        prepare.LOOKUP[90] = 2
        prepare.main()
        for path in sorted(Path(target).glob('*.json')):
            old = json.loads(path.read_bytes())
            new = json.loads((baseline / path.name).read_bytes())
            def codes(doc):
                return np.frombuffer(gzip.decompress(base64.b64decode(doc.pop('bytes'))), dtype='u1')
            a,b = codes(old),codes(new)
            if old != new or len(a)!=len(b) or len(a)!=old['grid']['w']*old['grid']['h']:
                raise ValueError('Layer mismatch')
            diff = np.flatnonzero(a!=b)
            if np.any(b[diff]!=8):
                raise ValueError('Unexpected change outside the exclusion mask')
            data[path.stem] = np.column_stack((diff,a[diff])).tolist()
    with Path('sulak.json').open('x', encoding='utf-8') as out:
        out.write(json.dumps(data,separators=(',',':'))+'\n')
