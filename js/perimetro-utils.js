/* Cálculos independientes del mapa y de NASA FIRMS.
 * Distancias Haversine y área geodésica aproximada sobre esfera WGS84.
 * La superficie calculada es planimétrica: NO es superficie quemada verificada.
 */
(function (factory) {
  const geo=factory();
  if (typeof module!=='undefined' && module.exports) module.exports=geo;
  if (typeof window!=='undefined') window.MetVlcPerimeter=geo;
})(function () {
  'use strict';
  const R=6371008.8;
  const RAD=Math.PI/180;
  const EPS=1e-10;
  function valid(p) {
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
      Math.abs(p.lat)<=90 && Math.abs(p.lng)<=180;
  }
  function distanceM(a,b) {
    const lat1=a.lat*RAD,lat2=b.lat*RAD;
    const dLat=(b.lat-a.lat)*RAD,dLng=(b.lng-a.lng)*RAD;
    const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;
    return 2*R*Math.atan2(Math.sqrt(Math.min(1,h)),Math.sqrt(Math.max(0,1-h)));
  }
  function areaM2(vertices) {
    if (!Array.isArray(vertices)||vertices.length<3) return 0;
    let sum=0;
    for (let i=0;i<vertices.length;i++) {
      const a=vertices[i],b=vertices[(i+1)%vertices.length];
      sum+=(b.lng-a.lng)*RAD*(2+Math.sin(a.lat*RAD)+Math.sin(b.lat*RAD));
    }
    const a=Math.abs(sum)*R*R/2;
    const earthArea=4*Math.PI*R*R;
    return Math.min(a,earthArea-a);
  }
  function perimeterM(vertices) {
    if (!Array.isArray(vertices)||vertices.length<3) return 0;
    return vertices.reduce((total,v,i)=>total+distanceM(v,vertices[(i+1)%vertices.length]),0);
  }
  function cross(a,b,p) {
    return (b.lng-a.lng)*(p.lat-a.lat)-(b.lat-a.lat)*(p.lng-a.lng);
  }
  function pointOnSegment(p,a,b) {
    const c=cross(a,b,p);
    return Math.abs(c)<EPS && p.lng>=Math.min(a.lng,b.lng)-EPS &&
       p.lng<=Math.max(a.lng,b.lng)+EPS && p.lat>=Math.min(a.lat,b.lat)-EPS &&
       p.lat<=Math.max(a.lat,b.lat)+EPS;
  }
  function segmentsIntersect(a,b,c,d) {
    if (pointOnSegment(c,a,b)||pointOnSegment(d,a,b)||
        pointOnSegment(a,c,d)||pointOnSegment(b,c,d)) return true;
    const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
    return (x>0)!==(y>0)&&(z>0)!==(w>0);
  }
  function isSimplePolygon(vertices) {
    if (!Array.isArray(vertices)||vertices.length<3||vertices.length>500||
        !vertices.every(valid)) return false;
    const n=vertices.length;
    for (let i=0;i<n;i++) {
      if (distanceM(vertices[i],vertices[(i+1)%n])<0.05) return false;
      for (let j=i+1;j<n;j++) {
        if (j===i+1 || (i===0&&j===n-1)) continue;
        if (segmentsIntersect(vertices[i],vertices[(i+1)%n],vertices[j],vertices[(j+1)%n])) return false;
      }
    }
    return areaM2(vertices)>0.01;
  }
  function includesPoint(point,vertices) {
    if (!valid(point)||!isSimplePolygon(vertices)) return false;
    let inside=false;
    for (let i=0,j=vertices.length-1;i<vertices.length;j=i++) {
      const a=vertices[i],b=vertices[j];
      if (pointOnSegment(point,a,b)) return true;
      if ((a.lat>point.lat)!==(b.lat>point.lat) &&
          point.lng<(b.lng-a.lng)*(point.lat-a.lat)/(b.lat-a.lat)+a.lng) inside=!inside;
    }
    return inside;
  }
  function geojsonRing(vertices) {
    if (!isSimplePolygon(vertices)) throw new Error('El perímetro no es un polígono simple');
    return vertices.map(v=>[v.lng,v.lat]).concat([[vertices[0].lng,vertices[0].lat]]);
  }
  return Object.freeze({areaM2,perimeterM,isSimplePolygon,includesPoint,geojsonRing});
});
