export type Point = {x:number; z:number};
export type Point3 = Point & {y:number};
export type Bounds = {minX:number;maxX:number;minZ:number;maxZ:number};
export type Tri = { points: readonly [Point3,Point3,Point3]; bounds: Bounds; key: string; cell: string; };
export const mul = (a: Point, scalar:number):Point => ({x:a.x*scalar,z:a.z*scalar});
export const add = (a: Point,b: Point):Point => ({x:a.x+b.x,z:a.z+b.z});
export const sub = (a: Point,b: Point):Point => ({x:a.x-b.x,z:a.z-b.z});
export const cross = (a:Point,b:Point):number => a.x*b.z-a.z*b.x;
export const norm = (a:Point):Point => mul(a,1/Math.hypot(a.x,a.z));
export const lerp = (a:Point,b:Point,t:number):Point => add(a,mul(sub(b,a),t));
export const ninety = (a:Point):Point => ({x:-a.z,z:a.x});
export const posArea = (poly:readonly Point[]):number => {
  if(poly.length<3)return 0;
  let sum=0;for(let i=1;i+1<poly.length;i++)sum+=cross(sub(poly[i],poly[0]),sub(poly[i+1],poly[0]));
  return Math.abs(sum)/2;
};
export function extent(contour:readonly Point[]):Bounds {
  return {minX:Math.min(...contour.map(p=>p.x)),maxX:Math.max(...contour.map(p=>p.x)),
    minZ:Math.min(...contour.map(p=>p.z)),maxZ:Math.max(...contour.map(p=>p.z))};
}
export const overlap = (a:Bounds,b:Bounds, eps=0):boolean => a.minX<b.maxX+eps&&a.maxX>b.minX-eps&&a.minZ<b.maxZ+eps&&a.maxZ>b.minZ-eps;
export const covers = (a:Bounds,b:Point, eps=0):boolean => b.x>=a.minX-eps&&b.x<=a.maxX+eps&&b.z>=a.minZ-eps&&b.z<=a.maxZ+eps;
export const rect = ({minX,maxX,minZ,maxZ}:Bounds):Point[] => [{x:minX,z:minZ},{x:maxX,z:minZ},{x:maxX,z:maxZ},{x:minX,z:maxZ}];
export function inflatedBox(center:Point,heading:Point,halfLength:number,halfWidth:number):Point[] {
  const u=mul(heading,halfLength),v=mul(ninety(heading),halfWidth);
  return [sub(sub(center,u),v),sub(add(center,u),v), add(add(center,u),v),add(sub(center,u),v)];
}
export function clip(subject:readonly Point[],convex:readonly Point[]):Point[] {
  const orientation = Math.sign(cross(sub(convex[1],convex[0]),sub(convex[2],convex[0])));
  let output=[...subject];
  for(let i=0;i<convex.length&&output.length;i++){
    const a=convex[i],b=convex[(i+1)%convex.length],d=sub(b,a);
    const input=output; output=[];
    let p=input.at(-1)!,pd=orientation*cross(d,sub(p,a));
    for(const q of input){
      const qd=orientation*cross(d,sub(q,a));
      if((pd>=0)!==(qd>=0)) output.push(lerp(p,q,pd/(pd-qd)));
      if(qd>=0)output.push(q);
      p=q;pd=qd;
    }
  }
  return output;
}
export function triY(triangle:Tri,p:Point):number|null {
  if(!covers(triangle.bounds,p,1e-6))return null;
  const [a,b,c]=triangle.points;
  const d=cross(sub(b,a),sub(c,a));
  const v=cross(sub(p,a),sub(c,a))/d,w=cross(sub(b,a),sub(p,a))/d,u=1-v-w;
  return Math.min(u,v,w)<-1e-6 ? null : u*a.y+v*b.y+w*c.y;
}
