"""Generate the original room shell and furniture, then export glTF."""
import bpy, math, sys
from pathlib import Path
out=Path(sys.argv[-1])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
def mat(name, rgb, rough=.72):
    m=bpy.data.materials.new(name);m.diffuse_color=(*rgb,1);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*rgb,1);p.inputs['Roughness'].default_value=rough
    return m
plaster=mat('Warm plaster',(.85,.71,.55))
soft=mat('Ivory trim',(.87,.78,.62))
window=mat('Pale daylight',(.46,.69,.76),.35)
fabric=mat('Oat linen',(.68,.47,.32))
sage=mat('Olive pillow',(.35,.39,.22))
brick=mat('Terracotta pillow',(.62,.27,.15))
walnut=mat('Walnut',(.33,.17,.095))
clay=mat('Clay',(.66,.38,.26))
leaf=mat('Olive leaves',(.23,.32,.13))
cream=mat('Ceramic',(.83,.72,.54))
black=mat('Warm metal',(.19,.132,.085))
art=mat('Muted blue',(.32,.43,.42))
soil=mat('Dry soil',(.12,.08,.046))
root=bpy.data.objects.new('Furniture',None);bpy.context.collection.objects.link(root)
def mesh(name, m, parent=None):
    o=bpy.context.object;o.name=name;o.data.materials.append(m);o.parent=parent
    return o
def cube(name,loc,dimensions,m,bevel=.02,parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=mesh(name,m,parent);o.dimensions=dimensions
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        b=o.modifiers.new('Soft edges','BEVEL');b.width=bevel;b.segments=2
        n=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL');n.keep_sharp=True
    return o
def cylinder(name,loc,r1,r2,depth,m,parent=root,vertices=24):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r1,radius2=r2,depth=depth,location=loc)
    o=mesh(name,m,parent)
    for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
    return o
cube('Back wall',(0,2.52,1.55),(8.2,.22,3.1),plaster)
cube('Left wall',(-4.05,0,1.55),(.19,5.05,3.1),plaster)
cube('Back skirting',(0,2.38,.10),(8,.08,.18),soft)
cube('Left skirting',(-3.92,0,.10),(.08,4.8,.18),soft)
cube('Window trim',(-1.75,2.36,1.91),(2.65,.14,1.69),soft)
cube('Window glass',(-1.75,2.27,1.91),(2.46,.07,1.50),window)
for x in [-2.57,-1.75,-.93]:cube('Window muntin',(x,2.22,1.91),(.055,.075,1.48),soft,.01)
cube('Window rail',(-1.75,2.20,1.89),(2.49,.075,.05),soft,.01)
cube('Window sill',(-1.75,2.19,1.04),(2.79,.32,.095),soft,.018)
cube('Art frame',(1.81,2.36,2.04),(1.05,.095,.79),walnut)
cube('Mat paper',(1.81,2.302,2.04),(.95,.026,.69),cream,.01)
cube('Artwork landscape',(1.81,2.283,2.02),(.72,.018,.48),art,.005)
cube('Artwork sun',(1.97,2.271,2.14),(.21,.015,.15),clay,.04)
cube('Sofa base',(-1.16,1.29,.34),(3.10,1.00,.37),fabric,.12,root)
cube('Sofa back',(-1.16,1.7,.71),(3.12,.28,.63),fabric,.12,root)
for x in [-2.65,.33]:cube('Rolled arm',(x,1.24,.57),(.34,1.12,.49),fabric,.14,root)
for x in [-2.06,-1.16,-.26]:
    cube('Seat cushion',(x,1.18,.56),(.83,.79,.19),fabric,.073,root)
    o=cube('Back cushion',(x,1.58,.81),(.86,.21,.45),fabric,.085,root);o.rotation_euler.x=-.14
for x,y,m,angle in [(-2.2,1.36,sage,.24),(-.28,1.34,brick,-.22)]:
    o=cube('Accent cushion',(x,y,.85),(.44,.19,.40),m,.077,root);o.rotation_euler.y=angle
for x in [-2.43,.10]:
    for y in [.98,1.65]:cube('Sofa leg',(x,y,.1),(.1,.1,.20),walnut,.016,root)
cylinder('Coffee table top',(-.4,-.23,.54),.65,.65,.085,walnut,vertices=48)
for ang in [0,2.09,4.19]:
    x=-.4+.42*math.cos(ang);y=-.23+.42*math.sin(ang);cylinder('Table leg',(x,y,.25),.037,.044,.51,black,vertices=12)
cube('Linen book',(-.51,-.14,.596),(.37,.23,.035),cream,.007,root)
cylinder('Tea cup',(-.19,-.32,.633),.067,.086,.102,clay,vertices=24)
cube('Sideboard',(2.54,1.84,.49),(1.62,.55,.68),walnut,.045,root)
for x in [1.85,3.24]:
    for y in [1.64,2.03]:cube('Cabinet leg',(x,y,.095),(.08,.08,.19),black,.012,root)
for x in [2.28,2.80]:cube('Cabinet handle',(x,1.54,.66),(.14,.028,.034),cream,.01,root)
cylinder('Planter',(3.17,.92,.21),.22,.31,.40,clay,vertices=32)
cylinder('Soil',(3.17,.92,.40),.28,.28,.028,soil,vertices=32)
cylinder('Plant stem',(3.17,.92,.73),.023,.014,.66,walnut,vertices=12)
for i in range(13):
    a=i*2.39;r=.12+(i%3)*.075
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=6,radius=1,location=(3.17+r*math.cos(a),.92+r*math.sin(a),.65+i*.044))
    o=mesh('Olive leaf',leaf,root);o.scale=(.21,.06,.035);o.rotation_euler=(.3,(-1)**i*.26,a)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'living-room.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/'living-room.glb'),export_format='GLB',export_apply=True)
