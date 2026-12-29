"""The central fountain. Lofted bronze figure in local metres, facing SE."""
from math import cos, sin, tau
from mathutils import Vector
import bl_geo as g


def monument(x, y):
    bronze, trim, dark = 'bronze', 'gold', 'patina'
    detail = not g.MOBILE_GEO
    k = 1.14 / g.PLAN
    ca, sa = cos(-.67), sin(-.67)

    def world(v):
        a,b,c = v
        return (x + k*(ca*a-sa*b), y + k*(sa*a+ca*b), 1.21 + c*1.14)

    def loft(rows, mat=bronze, n=10):
        # Elliptical sections (centre, lateral and sagittal radii).
        n = n if detail else max(5, n*2//3)
        pts = [Vector(r[:3]) for r in rows]
        rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i+1,len(rows)-1)] - pts[max(i-1,0)]).normalized()
            u = t.cross(Vector((0,1,0)))
            if u.length < .1:
                u = t.cross(Vector((0,0,1)))
            u.normalize()
            v = t.cross(u).normalized()
            rings.append([world(p + u*(cos(tau*j/n)*rows[i][4]) + v*(sin(tau*j/n)*rows[i][3]))
                          for j in range(n)])
        g.emit(mat,rings[0][::-1])
        for a,b in zip(rings,rings[1:]):
            for j in range(n):
                g.emit(mat,[a[j-1],a[j],b[j],b[j-1]],smooth=True)
        g.emit(mat,rings[-1])

    def cord(points, width=.017, mat=trim):
        for a,b in zip(points,points[1:]):
            g.beam(world(a),world(b),width,width,mat)

    # A stepped octagonal plinth and gilt inlay. The rim already blocks bodies.
    for h,r,s,d,mat in [(.27,1.07,1.03,.13,'stone_dark'),(.4,1.04,.91,.11,'stone_trim'),
                         (.51,.81,.77,.45,'stone_wall'),(.93,.84,.88,.06,trim),
                         (.99,.94,1,.12,'stone_trim'),(1.11,1.02,1.02,.1,'stone_dark')]:
        g.cyl(x,y,h,r,s,d,mat,segs=8,smooth=False)
    g.col_bl(x-.8,x+.8,y-.8,y+.8,.29,1.21,'wall','ray','plinth')
    g.shield_plaque(x,y-.737,.733,w=.24,h=.29,cloth=dark,style="cross")
    for i in range(8):
        a = (i+.5)*tau/8
        def spout(r,z):
            return (x+cos(a)*r,y+sin(a)*r,z)
        g.uv_sphere(*spout(.743,.73),.117,.117,.124,bronze,segs=8,rings=4)
        for j in range(7):
            def arc(t):
                return spout(.82+.76*t,.73+.52*t-.96*t*t)
            g.beam(arc(j/7),arc((j+1)/7),.018,.024,'cascade')
    # Barrel, powerful croup, withers, arched neck, narrow muzzle.
    loft([(-1.03,0,1.38,.09,.13),(-.92,0,1.38,.32,.35),(-.68,0,1.39,.415,.44),
          (-.37,0,1.36,.386,.4),(-.07,0,1.31,.414,.43),(.34,0,1.35,.4,.46),
          (.62,0,1.43,.37,.45),(.82,0,1.49,.255,.315),(.91,0,1.5,.082,.16)],n=16)
    loft([(.43,0,1.4,.34,.43),(.58,0,1.7,.31,.38),(.67,0,1.98,.245,.32),
          (.78,0,2.22,.19,.245),(.99,0,2.34,.155,.152)],n=14)
    loft([(.82,0,2.28,.13,.12),(1.01,0,2.29,.2,.229),(1.175,0,2.18,.15,.182),
          (1.31,0,2.04,.118,.112),(1.37,0,1.94,.123,.121),(1.37,0,1.88,.093,.087)],n=12)
    # Mane, tail and flyaway strands
    loft([(.97,0,2.45,.08,.06),(.72,0,2.44,.108,.094),(.5,0,2.24,.1,.119),
          (.35,0,1.99,.12,.09),(.16,0,1.8,.05,.03)],dark)
    loft([(-.87,0,1.6,.071,.09),(-1.09,.02,1.5,.115,.145),(-1.24,.05,1.19,.14,.18),
          (-1.26,.11,.92,.183,.149),(-1.47,.12,.67,.155,.137),(-1.68,.1,.6,.02,.015)],dark)
    for s in [-1,1]:
        loft([(.94,.105*s,2.38,.058,.066),(.91,.13*s,2.56,.045,.048),(.955,.149*s,2.68,.005,.006)],n=7)
        cord([(1.1,.186*s,2.31),(1.167,.16*s,2.28)],.038)
        cord([(.93,.125*s,2.45),(.995,.208*s,2.18),(1.3,.117*s,1.93),
              (1.365,.088*s,2.054),(1.43,0,2.055)])
        cord([(1.29,.12*s,1.94),(.82,.345*s,1.84),(.32,.23*s,2.18)],.021,dark)
        cord([(.27,.35*s,1.74),(.57,.396*s,1.43),(.865,.18*s,1.32),(.9,0,1.32)],.046)
        # Rear stifles and hocks, one leg trailing.
        m = .125*s
        loft([(-.68,s*.22,1.57,.17,.25),(-.675,s*.234,1.31,.203,.295),
              (-.55+m,s*.24,1.02,.131,.17),(-.81+m,s*.256,.63,.085,.095),
              (-.84+m,s*.26,.51,.056,.06),(-.87+m,s*.27,.23,.054,.06),
              (-.826+m,s*.27,.11,.086,.083)],n=9)
        # Raised foreleg folds back at the knee.
        leg = [(.59,s*.23,1.52,.15,.18),(.537,s*.23,1.18,.152,.18)]
        if s == -1:
            leg += [(.73,-.25,.98,.11,.126),(1.046,-.275,.93,.08,.097),
                    (1.02,-.277,.81,.068,.064),(.82,-.28,.6,.062,.066),(.795,-.28,.534,.077,.067)]
        else:
            leg += [(.59,.255,.9,.097,.113),(.6,.26,.675,.075,.079),(.58,.26,.3,.05,.057),
                    (.57,.26,.237,.068,.065),(.61,.26,.11,.078,.078)]
        loft(leg,n=9)
        for a,b,c in [(-.81+m,s*.27,0),(.81,-.28,.42) if s<0 else (.63,.26,0)]:
            loft([(a+.02,b,c,.1,.115),(a,b,c+.11,.087,.097),(a-.02,b,c+.15,.07,.064)],dark,n=8)
            cord([(a-.075,b+.066*s,c+.1),(a+.059,b+.081*s,c+.1)],.023)
        # Rider's articulated greaves, boot and stirrup
        loft([(-.13,s*.13,1.82,.141,.185),(.023,s*.347,1.69,.149,.154),
              (.184,s*.42,1.436,.104,.117),(.058,s*.482,1.226,.096,.102),
              (-.015,s*.5,1.041,.064,.07)],n=9)
        loft([(-.078,s*.5,1.04,.072,.098),(.058,s*.5,1.015,.087,.085),
              (.221,s*.5,.99,.04,.048)],dark,n=7)
        cord([(.015,.47*s,1.226),(-.013,.565*s,.919),(.133,.567*s,.919),(.129,.5*s,1.18)],.025)
        # Layered pauldrons and arms
        loft([(-.057,.236*s,2.266,.147,.176),(-.032,.251*s,2.421,.157,.176),
              (-.048,.221*s,2.506,.09,.124)],n=10)
        elbow = (.011,.371*s,2.085)
        fist = (.413,.379*s,2.374) if s<0 else (.335,.207,2.185)
        loft([(-.029,.275*s,2.34,.115,.115),(*elbow,.093,.102),(*fist,.074,.081)],n=8)
        loft([(*fist,.081,.094),(fist[0]+.09,fist[1],fist[2]+.025,.053,.066)],dark,n=7)
        cord([(-.19,.346*s,2.3),(-.055,.407*s,2.3),(.106,.344*s,2.3)],.027)
    # Cuirass, gorget, close helm with a dark visor slit and sweeping crest.
    loft([(-.12,0,1.69,.248,.207),(-.138,0,1.891,.227,.171),(-.095,0,2.047,.176,.152),
          (-.048,0,2.317,.266,.216),(-.051,0,2.448,.236,.145),(-.056,0,2.51,.113,.11)],n=12)
    for z,r,h,mat in [(1.946,.221,.057,trim),(2.492,.152,.055,trim),(2.54,.122,.055,dark),
                      (2.567,.155,.143,bronze),(2.71,.167,.049,dark),(2.759,.185,.029,trim)]:
        loft([(-.048,0,z,r,r*1.19),(-.043,0,z+h,r,r*1.21)],mat,n=12)
    loft([(-.052,0,2.779,.18,.203),(-.052,0,2.881,.144,.164),(-.057,0,2.96,.055,.066)],n=12)
    loft([(-.05,0,2.94,.049,.048),(-.1,0,3.117,.068,.085),(-.305,0,3.126,.066,.105),
          (-.507,0,3.005,.06,.092),(-.706,0,3.017,.008,.017)],dark,n=8)
    # Windblown cloak with scalloped pleats.
    def fold(i,t):
        a = i/12
        return world((-.16-t*(1.03+.24*sin(a*8)), (.5-a)*(.42+t*.58),
                      2.44-.72*t+.11*t*cos(a*31)+.13*sin(6*t)))
    for i in range(12):
        for j in range(6):
            g.emit(dark,[fold(i,j/6),fold(i+1,j/6),fold(i+1,(j+1)/6),fold(i,(j+1)/6)])
        g.beam(fold(i,1),fold(i+1,1),.026,.026,trim)
    cord([(.214,-.38,1.34),(.753,-.38,4.079)],.042)
    loft([(.724,-.38,3.916,.04,.054),(.76,-.38,4.103,.064,.094),
          (.81,-.38,4.4,.002,.002)],n=6)
    for a,b in [(-.94,-.27),(-.685,.27),(.61,.26)]:
        px,py,_ = world((a,b,0))
        g.col_bl(px-.076,px+.076,py-.076,py+.076,1.21,2,'wall','ray','hoof')
    # Separate bullet volumes leave space around the sculpture and between legs.
    for a,b,c,d,e in [(0,0,1.25,.55,.47),(.74,0,1.94,.32,.48),(-.06,0,2.37,.255,.58)]:
        px,py,h = world((a,b,c))
        g.col_bl(px-d,px+d,py-d,py+d,h-e,h+e,'wall','ray','equestrian')
