"""Rebuild TerraTrace pilot grids from the original ESA WorldCover 2020 and 2021 COGs.
Usage: python3 prepare.py --grids ../../dist/puan
Requires numpy, pyproj, GDAL Python bindings and g++ or clang++.
"""
import argparse
import base64
import ctypes
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.request import Request, urlopen

import numpy as np
from osgeo import gdal
from pyproj import Transformer

HERE=Path(__file__).resolve().parent
VERSIONS={2020:'v100',2021:'v200'}
SHA256={2020:'bf2d325a997ddf173102172c0039287557f565770c017d987cac680cc18b932d',2021:'b918f22481007830031ca0a38e0f797c5f1183377b08c1387341756728cef63f'}
# 0 missing, 1..6 comparable, 7 tied, 8 out-of-scope.
LOOKUP={0:0,10:1,20:2,30:2,40:3,50:4,60:5,70:8,80:6,90:8,95:8,100:8}
SITES=['cokertme','akbelen','bafa']
TOL=1e-10
gdal.UseExceptions()

def get_cog(year,folder):
    version=VERSIONS[year]
    source=f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/{version}/{year}/map/ESA_WorldCover_10m_{year}_{version}_N36E027_Map.tif'
    path=folder/f'{year}.tif'
    if not path.is_file():
        with urlopen(Request(source,headers={'Range':'bytes=0-'}),timeout=160) as response:
            raw=response.read()
        if hashlib.sha256(raw).hexdigest()!=SHA256[year]:
            raise ValueError('WorldCover download differs from the archived ESA COG')
        path.write_bytes(raw)
    if hashlib.sha256(path.read_bytes()).hexdigest()!=SHA256[year]:
        raise ValueError('WorldCover COG checksum failed')
    ds=gdal.Open(str(path))
    if ds.GetSpatialRef().GetAuthorityCode(None)!='4326' or ds.RasterCount!=1:
        raise ValueError('Expected single-band WorldCover WGS84 grid')
    return source,ds

def compiler(folder):
    so=folder/'overlay.so'
    subprocess.run([os.environ.get('CXX','g++'),'-std=c++17','-O3','-shared','-fPIC',str(HERE/'overlay.cpp'),'-o',str(so)],check=True)
    f=ctypes.CDLL(str(so)).intersect_pixels
    ptr=lambda t: np.ctypeslib.ndpointer(dtype=t,flags='C_CONTIGUOUS')
    f.argtypes=[ctypes.c_int]*4+[ptr('f8'),ptr('f8'),ptr('u1'),ptr('f8')]
    f.restype=None
    return f

def corners(grid,source):
    ox,dx,rx,oy,ry,dy=source.GetGeoTransform()
    if rx or ry or dx<=0 or dy>=0:
        raise ValueError('Expected north-up geographic pixels')
    w,h,x0,y0,step=[grid[k] for k in ('w','h','x0','y0','step')]
    if grid['epsg']!=32635 or step!=20: raise ValueError('Unexpected target grid')
    to_native=Transformer.from_crs(grid['epsg'],4326,always_xy=True)
    left,bottom,right,top=to_native.transform_bounds(x0,y0-h*step,x0+w*step,y0,densify_pts=101,errcheck=True)
    i=int(np.floor((left-ox)/dx))-2
    j=int(np.floor((top-oy)/dy))-2
    nx=int(np.ceil((right-ox)/dx))+2-i
    ny=int(np.ceil((bottom-oy)/dy))+2-j
    if i<0 or j<0 or i+nx>source.RasterXSize or j+ny>source.RasterYSize:
        raise ValueError('Target requires another WorldCover tile')
    # Reproject shared native pixel corners, using straight segments between neighbours.
    lon,lat=np.meshgrid(ox+dx*np.arange(i,i+nx+1),oy+dy*np.arange(j,j+ny+1))
    utm=Transformer.from_crs(4326,grid['epsg'],always_xy=True)
    x,y=utm.transform(lon,lat,errcheck=True)
    return (i,j,nx,ny),np.ascontiguousarray((x-x0)/step),np.ascontiguousarray((y0-y)/step)

def classify(cover):
    if not np.allclose(cover.sum(axis=2),1.,rtol=0.,atol=TOL): raise ValueError('Cell coverage mismatch')
    shares=cover[:,:,1:7]
    labels=np.argmax(shares,axis=2).astype('u1')+1
    ties=(np.abs(shares-shares.max(axis=2,keepdims=True))<=TOL).sum(axis=2)>1
    labels[ties]=7
    labels[cover[:,:,8]>TOL]=8
    labels[cover[:,:,0]>TOL]=0
    return labels

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--grids',type=Path,default=HERE.parents[1]/'dist/puan')
    parser.add_argument('--cogs',type=Path,default=HERE)
    parser.add_argument('--out',type=Path,default=HERE)
    args=parser.parse_args()
    args.cogs.mkdir(parents=True,exist_ok=True)
    args.out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        overlay=compiler(Path(temp))
        sources={y:get_cog(y,args.cogs) for y in VERSIONS}
        if sources[2020][1].GetGeoTransform()!=sources[2021][1].GetGeoTransform():
            raise ValueError('Unexpected change in source tile grid')
        for site in SITES:
            spec=json.loads((args.grids/f'{site}.json').read_bytes())
            if spec['site']!=site: raise ValueError('Site mismatch')
            grid=spec['grid']
            w,h=grid['w'],grid['h']
            window,x,y=corners(grid,sources[2020][1])
            i,j,nx,ny=window
            for year,(url,source) in sources.items():
                band=source.GetRasterBand(1)
                raw=band.ReadAsArray(*window)
                mask=band.GetMaskBand().ReadAsArray(*window)
                raw[mask==0]=0
                if not set(np.unique(raw)).issubset(LOOKUP): raise ValueError('Unsupported class')
                lut=np.zeros(256,dtype=np.uint8)
                for k,v in LOOKUP.items(): lut[k]=v
                codes=np.ascontiguousarray(lut[raw])
                cover=np.zeros((h,w,9),dtype='f8')
                overlay(h,w,ny,nx,x,y,codes,cover)
                labels=classify(cover)
                buf=labels.tobytes('C')
                data={'grid':grid,'year':year,'site':site,'source':url,'version':VERSIONS[year],
                      'bytes':base64.b64encode(gzip.compress(buf,compresslevel=9,mtime=0)).decode('ascii')}
                out=args.out/f'{site}-{year}.json'
                out.write_text(json.dumps(data,separators=(',',':'))+'\n',encoding='utf-8')
                print(site,year,'max area error (m2)',(np.abs(1-cover.sum(2))).max()*400,
                      'class counts',np.bincount(labels.ravel(),minlength=9).tolist(),
                      'size',out.stat().st_size,flush=True)
if __name__=='__main__': main()
