from math import dist

from network import Point


def unit(a: Point, b: Point) -> Point:
    length = dist(a, b)
    return (b[0] - a[0]) / length, (b[1] - a[1]) / length


def dot(u: Point, v: Point) -> float:
    return u[0] * v[0] + u[1] * v[1]


def project(p: Point, a: Point, b: Point) -> Point:
    if a == b:
        return a
    dx, dy = b[0]-a[0], b[1]-a[1]
    t = max(0., min(1., ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx + dy*dy)))
    return a[0]+t*dx, a[1]+t*dy
