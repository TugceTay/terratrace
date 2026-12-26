"""Fetch exact acquisitions from an authorized Google Earth Engine project.

Writes individual TT-DW-1 GeoJSON files for local import. No credentials are
written to the application. Production assets require an explicit import step.
"""
import argparse
from datetime import date, timedelta
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'dist' / 'uyum'
COLLECTION = 'GOOGLE/DYNAMICWORLD/V1'


def get_json(name):
    return json.loads((DATA / name).read_text(encoding='utf-8'))


def request_grid(g):
    return {'dimensions': {'width': 2*g['w'], 'height': 2*g['h']},
            'crsCode': 'EPSG:' + str(g['epsg']),
            'affineTransform': {'scaleX': 10, 'scaleY': -10, 'shearX': 0,
                                'shearY': 0, 'translateX': g['x0'], 'translateY': g['y0']}}


def features(site, day, grid, image, raster):
    import numpy as np
    w, h = grid['w']*2, grid['h']*2
    if (raster.shape != (h, w) or raster.dtype.kind not in 'iu' or
            raster.min() < 0 or raster.max() > 9 or not np.any(raster < 9)):
        raise ValueError('Beklenmeyen piksel değeri, boyut veya tümü eksik katman')
    meta = {'format': 'TT-DW-1', 'collection': COLLECTION, 'site': site, 'date': day,
            'width': w, 'height': h, 'cell': 10, 'crs': 'EPSG:' + str(grid['epsg']),
            'left': grid['x0'], 'top': grid['y0'], 'image': image}
    return {'type': 'FeatureCollection', 'features': [
        {'type': 'Feature', 'geometry': None, 'properties': {
            **meta, 'start': r, 'rows': raster[r:r+96].tolist()}}
        for r in range(0, h, 96)]}


def fetch(ee, scene, site, grid):
    day = scene['date']
    end = (date.fromisoformat(day)+timedelta(days=1)).isoformat()
    prefix = scene['datatake']+'_'
    suffix = '_T'+scene['tile']
    matches = (ee.ImageCollection(COLLECTION).filterDate(day, end)
               .filter(ee.Filter.stringStartsWith('system:index', prefix))
               .filter(ee.Filter.stringEndsWith('system:index', suffix))
               .filter(ee.Filter.eq('system:index', scene['image']))
               .aggregate_array('system:index').getInfo())
    if len(matches) != 1 or not re.fullmatch(prefix+r'\d{8}T\d{6}'+suffix, matches[0]):
        raise ValueError(f'Tekil çekim bulunamadı ({len(matches)} sonuç)')
    image = ee.Image(COLLECTION+'/'+matches[0]).select('label').unmask(9, False).toUint8()
    array = ee.data.computePixels({'expression': image, 'fileFormat': 'NUMPY_NDARRAY',
                                   'bandIds': ['label'], 'grid': request_grid(grid)})
    return features(site, day, grid, matches[0], array['label'])


def main():
    sites = get_json('alanlar.json')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', required=True)
    parser.add_argument('--site', choices=sites)
    parser.add_argument('--year', choices=sorted(sites['cokertme']['dates']))
    parser.add_argument('--out', type=Path, required=True)
    opt = parser.parse_args()
    folder = opt.out.resolve()
    if folder == ROOT or ROOT in folder.parents:
        parser.error('Çıktı için depo dışında bir klasör seçin.')
    import ee
    ee.Initialize(project=opt.project)
    folder.mkdir(parents=True, exist_ok=True)
    scenes = {s['date']:s for s in get_json('sahneler.json')}
    issues = []
    for site, info in sites.items():
        if opt.site and opt.site != site:
            continue
        for year, day in info['dates'].items():
            if opt.year and opt.year != year:
                continue
            dest = folder / f'TerraTrace_DW_{site}_{day}.geojson'
            if dest.exists():
                print('Mevcut dosya korundu', dest.name)
                continue
            try:
                scene = scenes[day]
                if scene['tile'] != info['products'][year].split('_')[1]:
                    raise ValueError('Karo farklı')
                data = fetch(ee, scene, site, info['grid'])
                with dest.open('x', encoding='utf-8') as fh:
                    json.dump(data, fh, separators=(',', ':'))
                print(dest.name, data['features'][0]['properties']['image'])
            except Exception as exc:
                issues.append(dest.name)
                print(site, day, str(exc), file=sys.stderr)
    if issues:
        sys.exit(f'{len(issues)} katman oluşturulamadı. Diğer sonuçlar korundu.')


if __name__ == '__main__':
    main()
