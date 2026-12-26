"""Check each transformation with GDAL/OGR independent polygon intersection."""
import argparse
from pathlib import Path
from osgeo import gdal,ogr,osr
import json,base64,gzip,tempfile
import numpy as np
from prepare import HERE,get_cog,compiler,classify,SITES,VERSIONS,LOOKUP

def srs(epsg):
    a=osr.SpatialReference()
    a.ImportFromEPSG(epsg)
    a.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    return a

def pixel(x,y,dx,dy):
    ring=ogr.Geometry(ogr.wkbLinearRing)
    for a,b in [(0,0),(1,0),(1,1),(0,1),(0,0)]:
        ring.AddPoint_2D(float(x+a*dx),float(y+b*dy))
    poly=ogr.Geometry(ogr.wkbPolygon);poly.AddGeometry(ring)
    return poly

def test_cases():
    with tempfile.TemporaryDirectory() as t:
        overlay=compiler(Path(t))
        x,y=np.meshgrid([0.,.5,1.],[0.,.5,1.])
        for rows,expected in [([1,1,2,2],7),([1,1,1,2],1),([1,8,1,1],8),([8,8,8,0],0)]:
            cover=np.zeros((1,1,9))
            overlay(1,1,2,2,x,y,np.asarray(rows,'u1'),cover)
            assert classify(cover)[0,0]==expected

def test_ogr(ds,grid,data):
    w,h=grid['w'],grid['h']
    labels=np.frombuffer(gzip.decompress(base64.b64decode(data['bytes'],validate=True)),dtype='u1').reshape(h,w)
    rng=np.random.default_rng(78211)
    # Both random samples and targeted samples near class boundaries.
    indices=np.r_[rng.choice(h*w,70,replace=False),rng.choice(np.flatnonzero(labels != np.roll(labels,1,axis=1)),80,replace=False),np.flatnonzero(labels==8)[:30]]
    to_utm=osr.CoordinateTransformation(srs(4326),srs(32635))
    to_ll=osr.CoordinateTransformation(srs(32635),srs(4326))
    ox,dx,_,oy,_,dy=ds.GetGeoTransform()
    for pos in indices:
        row,col=divmod(int(pos),w)
        x0=grid['x0']+20*col; y0=grid['y0']-20*row
        block=pixel(x0,y0,20,-20)
        lon,lat,_=to_ll.TransformPoint(x0+10,y0-10)
        startCol=int((lon-ox)/dx)-2; startRow=int((lat-oy)/dy)-2
        sub=ds.ReadAsArray(startCol,startRow,5,5)
        cover=np.zeros(9)
        for r in range(5):
            for c in range(5):
                patch=pixel(ox+dx*(c+startCol),oy+dy*(r+startRow),dx,dy)
                patch.Transform(to_utm)
                area=patch.Intersection(block).Area()
                cover[LOOKUP[sub[r,c]]]+=area
        assert abs(sum(cover)-400)<1e-5
        winner=0 if cover[0]>4e-8 else 8 if cover[8]>4e-8 else np.argmax(cover)
        assert winner==labels[row,col], (pos,winner,labels[row,col])
    return len(indices)
if __name__=='__main__':
    test_cases()
    p=argparse.ArgumentParser()
    p.add_argument('--out',type=Path,default=HERE)
    p.add_argument('--cogs',type=Path,default=HERE)
    a=p.parse_args()
    for year in VERSIONS:
        url,ds=get_cog(year,a.cogs)
        for site in SITES:
            data=json.loads((a.out/f'{site}-{year}.json').read_bytes())
            assert data['year']==year and data['site']==site and data['source']==url and data['version']==VERSIONS[year]
            print(year,site,test_ogr(ds,data['grid'],data),'OGR checks passed',flush=True)
