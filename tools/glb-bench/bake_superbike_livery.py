"""Bake the five side projections and their race plates into one sRGB atlas."""
from pathlib import Path

import gi
from PIL import Image

gi.require_version('Rsvg', '2.0')
from gi.repository import Rsvg

ink = '#101625'
white = '#fffdf3'
orange = '#ff570c'
sky = '#39dcea'
lime = '#bcfa05'
purple = '#6324dc'
yellow = '#ffcc01'
pink = '#ff207c'
red = '#f41232'
navy = '#062b62'
svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">']


def paint(fill, path):
    svg.append(f'<path fill="{fill}" d="{path}"/>')


def panel(index, color):
    if index:
        svg.append('</svg>')
    x, y = index % 2 * 512, index // 2 * 336
    svg.append(f'<svg x="{x}" y="{y}" width="512" height="336" overflow="hidden">')
    paint(color, 'M0 0H512V336H0Z')


def slashes(x, y, count, color, gap=10, height=18, width=6):
    for i in range(count):
        paint(color, f'M{x+i*gap} {y}h{width}l{-height*.55} {height}h{-width}Z')


# Split orange spear with a deep blue keel.
panel(0, orange)
paint(ink, 'M0 72L168 103L248 49L342 25L173 104L290 134L470 75L320 172L512 110V336H0Z')
paint(white, 'M0 61L128 92L247 108L420 90L285 116L211 155L195 115L88 85Z M249 188L449 121L333 181L300 216L197 245Z')
paint(orange, 'M0 88L224 161L333 113L247 188L0 289Z M245 233L404 178L318 222L412 254L286 235L0 289Z M412 181L512 102V164Z')
paint(white, 'M160 276L356 252L483 289Z M0 35L65 54L0 48Z M212 75L281 48L323 39Z')
slashes(344, 107, 4, ink, 9, 13, 5)
slashes(255, 249, 5, white, 8, 9, 5)

# Glacial blue with a red ribbon that rolls up behind the number.
panel(1, sky)
paint(navy, 'M0 74Q200 44 319 116Q380 159 512 64V171Q420 106 358 185T164 242L0 202Z')
paint(white, 'M0 15Q72 82 231 68T512 113L512 145Q408 98 345 101T223 92Q70 88 0 55Z')
paint(red, 'M0 45Q75 94 220 84Q303 79 386 103Q313 88 216 96Q74 100 0 57Z')
paint(white, 'M116 137Q220 248 338 181T512 171Q466 152 391 186T218 261L0 200Z')
paint(red, 'M156 211Q262 256 376 183Q311 244 193 246Z M412 65L512 10V89L457 111Z')
paint(navy, 'M91 285L375 239L429 304Z M241 35L290 56L242 51Z')
slashes(325, 68, 3, red, 10, 15, 6)
slashes(257, 112, 3, sky, 12, 10, 9)

# Electric lime, interlocking bolts and a broken chequer.
panel(2, ink)
paint(lime, 'M0 17H182L104 87L163 77L89 133L106 99L0 90Z M174 75L312 0H512V74L333 123L367 91L229 136L287 76L191 112Z')
paint(lime, 'M0 197L309 174L284 203L487 96L393 187L427 206L335 232L377 211L160 280L225 220L0 289Z M376 161L512 131V190Z')
paint(white, 'M106 35L83 76L0 52L0 45L76 62Z M226 155L305 113L278 144L417 68L341 133L353 108L247 171L267 143Z M214 279L377 232L303 265Z')
for row in range(3):
    for col in range(8):
        if (row+col) % 2 == 0:
            paint(ink, f'M{249+col*12-row*5} {34+row*11}h12l-5 11h-12Z')
slashes(281, 248, 6, lime, 10, 24, 6)
slashes(439, 151, 3, ink, 11, 15, 6)

# Neon arcs and a staggered halftone dissolve.
panel(3, purple)
paint(ink, 'M0 45Q97 14 190 107Q260 178 371 78L512 3V96Q353 100 323 170Q252 226 119 144L0 108Z M128 314L404 208L512 202V336Z')
paint(pink, 'M0 92Q108 -11 256 109Q174 68 145 73T0 139Z M168 249Q270 127 407 149Q316 180 287 212L345 198Q280 249 133 286Z M390 76L512 42V66L390 106Z M430 173L512 112V176Z')
paint(sky, 'M0 64Q132 5 205 68Q92 27 0 83Z M207 227Q305 111 469 119Q315 131 207 227Z M227 61L363 40L257 80Z M241 274L373 211L302 261Z')
paint(white, 'M253 101L320 72L285 100Z M271 231L335 208L284 237Z')
for row in range(5):
    for col in range(8):
        x, y = 323+col*10-row*4, 105+row*9
        svg.append(f'<circle cx="{x}" cy="{y}" r="{4-row*.72}" fill="{pink}"/>')

# Endurance yellow with a sweeping black speed block band.
panel(4, yellow)
paint(ink, 'M0 20L187 72L512 48V0H0Z M0 40L207 126L512 76V126L209 175L0 80Z M0 249L512 173V336H0Z')
paint(white, 'M0 52L207 133L512 86V116L208 165L0 73Z M162 251L414 190L284 247L0 283Z')
for i in range(10):
    x = 207+i*31
    paint(ink, f'M{x} {140-i*4.8}l22 -3.4l-5 17l-22 3.4Z')
for i in range(6):
    paint(ink, f'M{17+i*29} {64+i*11.3}l21 8l-4 10l-21 -8Z')
paint(yellow, 'M227 274L408 219L365 259Z M418 205L512 166V199Z')
paint(white, 'M172 54L285 51L221 65Z')
slashes(300, 232, 4, ink, 13, 36, 10)
svg.append('</svg>')

# Slanted, bevelled racing numerals. Transparent gutters isolate the mip levels.
digits = {
    '1': 'M2 17L18 0H42V72H21V19L2 34Z',
    '2': 'M0 12L12 0H38L48 10V33L19 52V56H48V72H0V43L29 24V16H19V25H0Z',
    '3': 'M0 11L11 0H38L48 10V29L41 36L48 42V61L37 72H10L0 62V48H19V56H29V43H14V29H29V16H19V23H0Z',
    '4': 'M18 0H37L18 40H27V24H45V40H51V55H45V72H27V55H0V40Z',
    '5': 'M0 0H48V16H18V27H38L48 37V61L37 72H10L0 62V49H19V56H29V42H0Z',
    '6': 'M0 12L12 0H38L48 10V22H29V16H19V29H39L48 38V61L37 72H10L0 62Z M19 43V56H29V43Z',
    '7': 'M0 0H48V18L26 72H5L28 17H0Z',
    '8': 'M10 0H38L48 10V29L41 36L48 43V62L38 72H10L0 62V43L7 36L0 29V10Z M19 15V29H29V15Z M19 43V57H29V43Z',
    '9': 'M0 11L11 0H38L48 10V60L36 72H10L0 62V50H19V56H29V43H10L0 33Z M19 16V29H29V16Z',
}
for i, (number, fill) in enumerate(zip(['27', '52', '84', '36', '19'], [white, sky, lime, pink, yellow])):
    x, y = 600+i % 3*168, 760+i//3*168
    svg.append(f'<g transform="translate({x} {y}) rotate(-5) skewX(-13) translate(-51 -36)" stroke-linejoin="round" fill-rule="evenodd">')
    for stroke, width in [(white, 14), (ink, 10), (fill, 0)]:
        for j, digit in enumerate(number):
            svg.append(f'<path d="{digits[digit]}" transform="translate({54*j} 0)" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>')
    svg.append('</g>')
svg.append('</svg>')

atlas = Rsvg.Handle.new_from_data(''.join(svg).encode()).get_pixbuf()
pixels = Image.frombytes('RGBA', (1024, 1024), atlas.get_pixels())
pixels.quantize(256, dither=Image.Dither.NONE).save(Path(__file__).resolve().parents[2] / 'public/assets/cars/superbike/racing.png', optimize=True)
