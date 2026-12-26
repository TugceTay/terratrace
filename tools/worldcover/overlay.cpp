// Intersections in units of one target cell. Coordinates translated to its origin.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
using std::min;
using std::max;
struct Point { double x,y; };
static int clip(const Point* src, int n, Point* dst, bool vertical, double edge) {
  if (!n) return 0;
  int count=0;
  Point a=src[n-1];
  auto dist=[=](Point p){
    const double u=vertical?p.x:p.y;
    return edge==0.0 ? u : 1.0-u;
  };
  double pa=dist(a);
  for(int k=0;k<n;k++){
    const Point b=src[k];
    const double pb=dist(b);
    if((pa>=0)!=(pb>=0)){
      const double f=pa/(pa-pb);
      dst[count++]={a.x+(b.x-a.x)*f,a.y+(b.y-a.y)*f};
    }
    if(pb>=0) dst[count++]=b;
    a=b;pa=pb;
  }
  return count;
}
extern "C" void intersect_pixels(int h,int w,int ny,int nx, const double *x, const double *y, const uint8_t *codes, double* cover) {
  // Native pixels are convex quadrilaterals. Clipping adds at most four vertices.
  for(int r=0;r<ny;r++) for(int s=0;s<nx;s++) {
    const int pos=r*(nx+1)+s, offsets[4]={pos,pos+1,pos+nx+2,pos+nx+1};
    double x0=x[pos],x1=x[pos],y0=y[pos],y1=y[pos];
    for (const auto m:offsets){
      x0=min(x0,x[m]); x1=max(x1,x[m]);
      y0=min(y0,y[m]); y1=max(y1,y[m]);
    }
    const int ix0=max(0,int(std::floor(x0))), ix1=min(w,int(std::ceil(x1)));
    const int iy0=max(0,int(std::floor(y0))), iy1=min(h,int(std::ceil(y1)));
    for(int j=iy0;j<iy1;j++) for(int i=ix0;i<ix1;i++){
      Point a[12], b[12];
      for(int k=0;k<4;k++) a[k]={x[offsets[k]]-i,y[offsets[k]]-j};
      int n=clip(a,4,b,true,0.);
      n=clip(b,n,a,true,1.);
      n=clip(a,n,b,false,0.);
      n=clip(b,n,a,false,1.);
      double ar=0;
      for(int k=0,l=n-1;k<n;l=k++) ar+=a[l].x*a[k].y-a[k].x*a[l].y;
      cover[(j*w+i)*9+codes[r*nx+s]]+=.5*std::abs(ar);
    }
  }
}
