"""One connected coat from the poll through all four pasterns."""
import bpy,bmesh
from math import sin,cos,pi,atan2
from mathutils import Vector
def coat(source,split,heights):
    trunk=source.data
    verts=[tuple(v.co) for v in list(trunk.vertices)[:split]]
    faces=[tuple(p.vertices) for p in trunk.polygons if max(p.vertices)<split]
    # Remove the duplicate barrel. Retain the detailed skull, face and ears.
    bm=bmesh.new()
    bm.from_mesh(trunk)
    bmesh.ops.delete(bm,geom=list(bm.verts)[:split],context='VERTS')
    bm.to_mesh(trunk)
    bm.clear()
    verts=[(x,y,z+.105*max(0,min(1,(1.18-z)/.39))*max(0,min(1,(x-.12)/.33))) for x,y,z in verts]
    # Sculpt closed muscular lobes with a broad proximal insertion. The
    # remesh is confined to the rump, chest, neck and upper limbs.
    roots=[]
    for f in (False,True):
        for s in (-1,1):
            x=.693 if f else -.797
            y=.232*s
            roots.append((x,y,f))
            n=24
            first=len(verts)
            for j,(z,dx,rx,ry) in enumerate([
                (.605,0,.091,.083),(.78,0,.115,.098),(.89,0,.137,.109),
                (1.01,-.024,.177 if f else .208,.14),
                (1.16,-.015,.207 if f else .24,.153),
                (1.3,-.018,.194 if f else .222,.145),
                (1.46,-.054 if f else .02,.14,.106),(1.54,-.071 if f else .03,.052,.042)]):
                start=len(verts)
                for i in range(n):
                    a=i*2*pi/n
                    verts.append((x+dx+rx*cos(a),y*(1-max(0,z-1.08)*.64)+ry*sin(a),z))
                    if j:
                        b=start+i
                        c=start+(i+1)%n
                        faces.append((b-n,c-n,c,b))
            faces.extend([tuple(reversed(range(first,first+n))),tuple(range(start,start+n))])
    mesh=bpy.data.meshes.new('Continuous coat')
    mesh.from_pydata(verts,[],faces)
    obj=bpy.data.objects.new('Coat',mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    mesh.remesh_voxel_size=.021
    bpy.ops.object.voxel_remesh()
    relax=obj.modifiers.new('Muscle transition','SMOOTH')
    relax.factor=.82
    relax.iterations=6
    bpy.ops.object.modifier_apply(modifier=relax.name)
    dec=obj.modifiers.new('Field topology','DECIMATE')
    dec.ratio=min(1,3500/len(obj.data.vertices))
    bpy.ops.object.modifier_apply(modifier=dec.name)
    mesh=obj.data
    bm.from_mesh(mesh)
    cut=.742
    bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
        dist=.00001,plane_co=(0,0,cut),plane_no=(0,0,1),clear_inner=True)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.004)
    boundary=[v for v in bm.verts if v.is_boundary]
    for x,y,f in roots:
        ring=[v for v in boundary if v.co.x*x>0 and v.co.y*y>0]
        assert len(ring)>6 and all(abs(v.co.x-x)<.19 for v in ring)
        def az(v):return atan2(v.co.y-y,v.co.x-x)
        # Walk actual boundary edges, not the polar sort of a non-convex cut.
        prev=[min(ring,key=az)]
        while len(prev)<len(ring):
            prev.append(next(e.other_vert(prev[-1]) for e in prev[-1].link_edges
                             if e.is_boundary and e.other_vert(prev[-1]) not in prev))
        if (az(prev[1])-az(prev[0]))%(2*pi)>pi:prev.reverse()
        count=len(prev)
        a0=az(prev[0])
        _,mid,carpus,fet,sole=heights(f)
        for z,rx,ry in [(.704,.104,.09),(carpus+.071,.078,.070),(carpus+.032,.078,.073),
                        (carpus,.084,.076),(carpus-.037,.074,.067),(carpus-.09,.056,.05),
                        (fet+.134,.05,.042),(fet+.063,.055,.048),(fet+.025,.067,.056),
                        (fet,.072,.062),(fet-.034,.061,.055),(sole+.055,.053,.049),
                        (sole,.054,.051),(sole-.04,.041,.04)]:
            row=[]
            for i in range(count):
                a=a0+2*pi*i/count
                row.append(bm.verts.new((x+rx*cos(a),y+ry*sin(a),z)))
            for i in range(count):bm.faces.new((prev[i-1],prev[i],row[i],row[i-1]))
            prev=row
        bm.faces.new(prev)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    seen=set()
    todo=[next(iter(bm.verts))]
    while todo:
        v=todo.pop()
        if v in seen:continue
        seen.add(v)
        todo.extend(e.other_vert(v) for e in v.link_edges)
    assert len(seen)==len(bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
    attr=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
    for v,col in zip(mesh.vertices,attr.data):
        x,y,z=v.co
        t=max(0,min(1,(z-.53)/.4))
        shade=.91+.16*sin(3*(z-1.2))+.075*abs(v.normal.y)
        col.color_srgb=tuple((a+(b*shade-a)*t)/255 for a,b in zip((56,40,34),(135,72,46)))+(1,)
    mesh.materials.append(trunk.materials[0])
    return obj
