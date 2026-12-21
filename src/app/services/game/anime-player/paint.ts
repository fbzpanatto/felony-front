import { CanvasTexture, ImageLoader, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { tiles, grid } from './mesh';

type Pen = CanvasRenderingContext2D;
function shape(p: Pen, color: string, d: string) {
  p.fillStyle = color;
  p.fill(new Path2D(d));
}

function line(p: Pen, color: string, w: number, d: string) {
  p.lineWidth = w;
  p.strokeStyle = color;
  p.stroke(new Path2D(d));
}

function box(p: Pen, color: string, x=0, y=0, w=1024, h=1024) {
  p.fillStyle = color;
  p.fillRect(x,y,w,h);
}

function oval(p: Pen, color: string, x: number, y: number, w: number, h: number) {
  p.fillStyle = color;
  p.beginPath();
  p.ellipse(x,y,w,h,0,0,Math.PI*2);
  p.fill();
}

function face(p: Pen, portrait: HTMLImageElement) {
  p.filter = 'saturate(.94) brightness(1.025)';
  p.drawImage(portrait,340,76,580,1000,0,0,1024,1024);
  p.filter = 'none';
  p.scale(1024/580,1024/1000);
  p.translate(-340,-76);
  p.lineCap = 'round';
  line(p,'#321915',9,'M519 839C531 856 746 838 763 821');
  shape(p,'#b95730','M582 872Q619 879 662 866Q619 888 582 872');
  shape(p,'#9f4927','M621 652Q623 687 610 716L629 709Z M597 745L620 760 611 746Z M647 755L663 744 656 744Z');
}

function hair(p: Pen) {
  box(p,'#171519');
  shape(p,'#261e1c','M203 0Q353 289 230 633L372 463 361 915 535 1024 827 536 902 0Z');
  shape(p,'#493026','M237 0Q288 103 271 487L346 339 329 576Q401 357 384 229L438 309 436 157Q512 254 560 504L545 359Q606 455 649 668L697 472Q691 175 486 0Z');
  shape(p,'#35251f','M421 0Q685 264 698 512L713 341 791 728Q797 254 653 0Z');
  shape(p,'#96624666','M246 185Q315 150 411 222L348 213 406 286 325 251 369 426Z M498 174Q640 228 663 388L594 294 623 380Z');
  line(p,'#603e2d',9,'M370 65Q399 188 357 338 M570 77Q668 219 674 368');
  line(p,'#140f14',9,'M412 234Q394 513 355 650 M730 496Q710 702 564 984');
}

function nape(p: Pen) {
  box(p,'#dc7f41');
  shape(p,'#a45631','M0 560L127 678 380 811 651 798 894 668 1024 572V1024H0Z');
  shape(p,'#281e1d','M0 0H1024V474L972 666 884 755 826 734 785 797 626 824 411 841 233 805 144 746 97 765 48 642 0 474Z');
}

function lapel(p: Pen) {
  box(p,'#30303b');
  shape(p,'#943629','M0 0H494L278 615 0 980Z');
  line(p,'#16141f',24,'M469 0L250 618 12 986 M0 1004H1024');
  line(p,'#736263',6,'M495 0L278 622 28 961 M0 975H1024');
}

function neck(p: Pen, portrait: HTMLImageElement) {
  box(p,'#e8944e');
  p.save();
  p.filter = 'saturate(.94) brightness(1.025)';
  p.drawImage(portrait,405,1081,447,93,0,0,512,1024);
  p.restore();
  const shadow = p.createLinearGradient(0,252,0,735);
  shadow.addColorStop(0,'#843e24');
  shadow.addColorStop(.48,'#b95d32');
  shadow.addColorStop(1,'#dc8140');
  p.fillStyle = shadow;
  p.fill(new Path2D('M0 0H1024V648L920 551 799 610 664 512 512 648 431 465 346 518 245 663 148 530 56 474 0 648Z'));
  shape(p,'#733521','M0 0H512V384L418 308 319 431 254 535 153 374 62 253 0 316Z');
  shape(p,'#c86d36','M46 361L116 492 188 878 144 755Z M446 383L396 543 315 902 362 782Z M187 573L249 678 306 576 258 740Z');
  shape(p,'#f7ac5d','M215 727L256 769 282 731 264 844 243 858Z');
  line(p,'#93441e',3,'M110 448Q141 660 194 861 M400 471Q362 724 312 859 M230 696L249 716 275 698 M238 799L266 793 M61 893Q182 850 214 943 M294 941Q340 873 433 898');
  for (let i=0;i<44;i++) {
    const x=63+(i*43)%362;
    const y=432+160*Math.exp(-Math.pow((x-253)/90,2))+(i*29)%50;
    line(p,'#582a1888',2,'M'+x+' '+y+'l'+(x<253?6:-6)+' 12');
  }
}

function plain(p: Pen) {
  box(p,'#ffffff');
  p.scale(2,1);
  p.translate(-512,0);
  shape(p,'#c39588','M519 0H1024V174L872 212 777 150 699 230 523 167Z');
  shape(p,'#c59a90','M512 163L608 144 625 326 599 273 617 442 572 569 578 731 548 597 523 744Z M1024 127L897 330 912 286 871 475 955 391 924 641 1024 772Z');
  shape(p,'#ffe7d1','M693 521L734 418 777 462 738 462 713 622Z M776 215L812 359 861 265Z');
  line(p,'#8b645b',4,'M645 432L685 393 M890 418L839 480 M632 475L615 578 M704 390L732 380');
  line(p,'#a67662',3,'M621 412L678 395 M652 412L697 402 M832 176L792 351');
  for(let i=0;i<86;i++) {
    const x=529+(i*53)%479, y=225+(i*i*41)%579;
    line(p,'#78332577',1.8,'M'+x+' '+y+'l-5 14');
  }
}

function ear(p: Pen, portrait: HTMLImageElement) {
  box(p,'#de8748');
  p.filter = 'saturate(.94) brightness(1.025)';
  p.drawImage(portrait,930,582,67,202,117,0,525,1024);
}

function palm(p: Pen) {
  box(p,'#ec9958');
  shape(p,'#c76b3d','M0 312L174 523 243 752 180 688 153 963 0 1024Z M737 628L820 326 1024 312V1024H853Z');
  shape(p,'#f5a861','M343 696L432 349 368 653 371 755Z M457 690L470 256 480 677 496 764 462 746Z M531 344L575 702 564 775 552 721Z M604 401L668 762 646 707Z');
  shape(p,'#d67c43','M420 431L384 721 418 611Z M503 566L513 711 542 795 511 761Z M600 634L617 800 632 737Z');
  line(p,'#bf6a39',5,'M330 801L348 777 363 790 M440 778Q463 747 476 775 M546 769L565 753 584 781 M648 788L664 816');
  line(p,'#934525',6,'M788 435L979 610 M828 728L967 695 M161 235L213 401');
}

function finger(p: Pen) {
  box(p,'#e99654');
  shape(p,'#b96138','M0 0H268L232 474 292 541 269 721 318 960 0 1024Z M776 0H1024V1024H699L786 760 743 611Z');
  line(p,'#ac542e',9,'M385 502Q506 478 608 506 M439 543L557 540 M438 753Q497 741 598 762');
  shape(p,'#ffb980','M405 928V853Q419 796 530 804Q619 805 619 851L600 928Z');
  line(p,'#ba6038',8,'M405 910V853Q419 796 530 804Q619 805 619 851');
}

function shirt(p: Pen) {
  box(p,'#236071');
  shape(p,'#306c79','M121 324L203 216 251 242 303 199 346 147 282 296 141 423Z M141 778L231 564 179 752Z M548 833L700 467 895 280 808 551Z');
  shape(p,'#102848','M52 631L162 774 238 745 147 796Z M289 792L381 685 364 757 476 581 399 770Z M512 911L725 778 659 845 853 782 689 906Z');
  shape(p,'#0d203c','M88 882L203 831 314 733 293 800 422 699 348 782 403 771 321 834 146 916 235 860Z');
  shape(p,'#335d87','M125 937L209 863 325 827 297 862 384 825 253 917 330 871Z M423 730L480 541 470 635Z');
  shape(p,'#284e75','M0 0H1024V36L913 71 848 67 613 52 521 103 370 70 301 156 226 183 161 122 130 94 76 141 0 62Z');
  for(const flip of [false,true]) {
    p.save();
    if(flip) { p.translate(512,0); p.scale(-1,1); }
    shape(p,'#112948','M0 91L80 214 93 287 110 161 142 122 105 312 121 448 93 391 106 672 50 467 84 786 26 908 0 1024Z');
    shape(p,'#28547b','M130 252L204 134 155 260 114 456Z M46 513L172 859 107 761 94 885 63 1007 32 975 73 786Z');
    shape(p,'#0c1a34','M0 280L69 348 93 546 55 441 74 624 14 516Z M79 366L103 243 90 378 107 536Z');
    line(p,'#071428',3,'M87 143Q48 224 73 344L96 483 M70 815L126 613 M109 346L126 409');
    p.restore();
  }
  shape(p,'#102642','M189 113L251 141 346 73 265 171 229 186Z M174 199L250 225 198 205Z M114 974L343 816 239 911 301 885 197 954Z M383 538L339 871 386 763Z');
  shape(p,'#284e75','M271 243L412 112 371 128Z M198 430L181 747 130 941Z M275 761L388 414 330 512Z M553 93L663 179 580 582Z M626 923L931 715 858 789Z M916 372L864 704 886 648 940 760Z');
  shape(p,'#10213b','M521 179L621 497 575 452 598 700 538 551Z M990 148L932 348 970 316 952 560 1024 282Z');
  shape(p,'#152c4b','M0 0H1024V45Q765 90 512 30 Q260 156 0 40Z');
  line(p,'#0b1a2a',5,'M0 9Q252 23 512 9Q768 23 1024 9');
  line(p,'#102038',5,'M0 39Q260 155 512 31Q780 90 1024 45 M0 968L81 982 244 966 380 978 512 968 842 985 1024 968');
  line(p,'#537497',5,'M0 27Q260 126 512 20Q780 76 1024 32');
  shape(p,'#102846','M299 341L308 485 355 514 395 492 383 505 349 533 292 514Z');
  shape(p,'#183958','M307 341H395V482L350 506 307 486Z');
  line(p,'#0d2138',5,'M307 338H395V486L350 506 307 487Z');
  line(p,'#40668c',5,'M309 350H394');
  box(p,'#0b172c',383,352,22,42);
  box(p,'#ffcf86',388,359,12,8);
  line(p,'#0e2036',3,'M60 759L103 808 M307 784L342 732 M378 787L290 838 M565 693L620 795 M906 733L834 799 M710 162L746 189');
  line(p,'#122841',3,'M188 116L228 161 287 132 M222 187L269 165 M107 951L179 911 M350 785L380 612');
}

function cotton(p: Pen) {
  p.scale(1,.5);
  for(let i=0;i<2;i++) {
    box(p,'#236071');
    shape(p,'#132b47','M0 0L161 121 335 654 256 551 302 1004H0Z M759 1024L827 342 891 561 915 301 1024 157V1024Z');
    shape(p,'#306c79','M321 156L435 781 313 459Z M565 86L710 915 724 728Z');
    shape(p,'#0f203b','M0 382L166 452 211 807 152 683 182 1010H0Z M928 423L1024 288V854Z');
    shape(p,'#0e1e35','M61 889L255 574 199 766 373 634 233 897Z M992 671L722 758 868 752 931 922Z');
    shape(p,'#31587e','M319 851L567 491 422 802 543 726 430 858Z');
    line(p,'#0b1c33',6,'M0 902Q220 881 400 907T790 904L1024 900');
    line(p,'#102437',7,'M0 941Q202 916 345 946T707 943T1024 940 M295 508L206 220 M808 421L850 659');
    line(p,'#496989',5,'M0 953H1024');
    p.translate(0,1024);
  }
  p.translate(0,-2048);
  p.translate(240,380);
  p.scale(.54,.54);
  flag(p);
}

function flag(p: Pen) {
  box(p,'#8d362a',420,505,184,278);
  box(p,'#178450',427,519,170,250);
  shape(p,'#ffdb55','M437 644L512 537 587 644 512 750Z');
  oval(p,'#18488d',512,644,29,62);
  line(p,'white',9,'M486 628Q511 611 540 665');
}

function denim(p: Pen, outfit: HTMLImageElement) {
  box(p,'#576b80');
  shape(p,'#34475d','M512 329L656 488 621 431 822 488 637 509 672 552 512 519Z M1024 365L855 445 928 427 820 545 1024 476Z M512 780L647 872 713 839 665 912 807 895 647 941 512 921Z');
  line(p,'#374354',7,'M512 0V1024 M0 978H1024 M649 115H913V239L793 279 649 239Z');
  line(p,'#b29c83',3,'M524 0V1024 M0 960H1024 M646 135H914 M665 134V229L793 265 901 232V131');
  const bands = [
    [0,632,519,678],[.19,735,528,687],[.45,994,576,689],
    [.55,1077,586,690],[.79,1310,604,712],[.92,1441,613,725],[1,1504,617,721],
  ];
  for (let i=1;i<bands.length;i++) {
    const [v,y,left,right] = bands[i-1], [next,end,l,r] = bands[i];
    for (let row=Math.floor(v*1024);row<Math.floor(next*1024);row++) {
      const t=(row/1024-v)/(next-v);
      const x=left+(l-left)*t;
      p.drawImage(outfit,x,y+(end-y)*t,right+(r-right)*t-x,1,0,row,512,1);
    }
  }
  shape(p,'#14213972','M18 472L243 538 174 529 70 555 131 524Z M465 470L295 535 423 526 263 570 390 565 465 535Z M530 549L731 583 621 588 750 619 582 605Z M993 569L781 626 887 618 818 663 972 614Z');
  line(p,'#8399aa88',5,'M78 478L184 510 M304 547L423 521 M622 562L764 584 M849 635L945 600');
}

const black='#171824', leather='#343440', shine='#535360';

function coat(p: Pen, outfit: HTMLImageElement) {
  box(p,'#30303a');
  shape(p,'#20202a','M512 201L661 598 595 531 659 858 512 909Z M1024 200L856 672 938 580 822 898 1024 905Z');
  shape(p,'#3d3c45','M626 251H890L755 449 776 358 704 405Z M680 793L867 687 791 796 832 780 797 898Z');
  box(p,'#607286',0,0,1024,215);
  line(p,black,4,'M0 215H1024');
  box(p,'#292934',0,916,1024,108);
  line(p,black,5,'M0 916H1024 M0 1015H1024');
  p.save();
  p.clip(new Path2D('M0 76L153 0H353L512 76V1024H0Z'));
  p.drawImage(outfit,323,76,378,542,0,0,512,1024);
  p.restore();
  shape(p,'#607286','M10 120L143 0H176L117 119Z M502 120L369 0H336L395 119Z');
  shape(p,'#96382a','M72 0H440L344 120 313 196H194L161 112Z');
  shape(p,'#173a47','M111 0H401L319 137 315 206 196 202 192 137Z');
  line(p,'#0e232b',5,'M148 0Q256 112 364 0');
  shape(p,'#1c1b268a','M0 475L105 695 44 641 116 874 28 801 82 916H0Z M512 409L403 673 445 630 372 830 417 803 395 911 512 886Z');
  line(p,'#ad8354',4,'M194 193L166 1001 M318 193L349 998');
  shape(p,'#12152675','M15 763L158 861 63 837 150 910 17 866Z M493 792L364 857 419 852 375 878 500 842Z M521 834L797 886 658 895 710 918 530 887Z M987 726L789 847 891 812 851 866 1002 805Z');
  line(p,'#9294aa59',4,'M35 753L133 816 M502 769L411 828 M598 822L776 863 M835 842L965 769');
}

function sleeve(p: Pen) {
  box(p,leather);
  shape(p,'#222332','M0 0L246 273 128 242 368 588 159 495 406 769H0Z M1024 0L752 369 868 320 659 630 806 583 687 825H1024Z');
  shape(p,shine,'M252 173L501 209 374 389 392 287Z M146 381L571 693 322 601 395 684Z M405 684L692 492 572 660Z');
  box(p,'#607286',0,0,1024,255);
  shape(p,'#50637c','M0 0L218 255H0Z M1024 0L690 255H1024Z');
  shape(p,'#161523ad','M32 501L276 610 535 532 339 635 430 626 315 672Z M667 606L955 465 790 642 973 614 644 731 741 618Z M121 718L384 756 530 697 402 787Z');
  line(p,'#8183968a',6,'M122 508L280 580 437 555 M488 667L629 614 M728 569L874 494 M455 789L599 729');
  box(p,'#252634',0,800,1024,224);
  line(p,black,10,'M0 251H1024 M0 801H1024 M0 988H1024');
  line(p,shine,6,'M0 831H1024 M0 967H1024');
  for(let x=0;x<1024;x+=23) line(p,'#151520',4,'M'+x+' 812v172');
}

function collar(p: Pen) {
  box(p,'#30303b');
  line(p,black,14,'M0 19H1024 M0 973H1024');
}

function sneaker(p: Pen) {
  box(p,'#16191f');
  box(p,black,0,0,1024,129);
  box(p,'#242835',165,160,182,446);
  for(let i=0;i<5;i++) line(p,'#c9b79e',25,'M146 '+(205+i*78)+'l210 19');
  shape(p,'#373a41','M376 450L635 213 466 473 651 424 405 572Z M706 115H841V524H706Z');
  line(p,'#090a10',13,'M112 333Q268 800 419 359 M656 227V645 M887 226V673');
  box(p,'#f2dfbc',0,772,1024,252);
  box(p,'#b09679',0,783,1024,68);
  box(p,'#fff3d2',0,787,1024,12);
}

export async function paintedAtlas(
  portraitUrl='assets/characters/protagonist-face.webp',
  outfitUrl='assets/characters/protagonist-outfit.webp',
): Promise<CanvasTexture> {
  const unit = 512;
  const loader = new ImageLoader();
  const [portrait,outfit] = await Promise.all([loader.loadAsync(portraitUrl),loader.loadAsync(outfitUrl)]);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = unit*grid;
  const ctx = canvas.getContext('2d', {willReadFrequently:true})!;
  const draw = {
    face: (p: Pen) => face(p,portrait), coat: (p: Pen) => coat(p,outfit),
    denim: (p: Pen) => denim(p,outfit), sleeve, sneaker, collar, ear: (p: Pen) => ear(p,portrait), palm, finger,
    shirt, cotton, plain, hair, nape, lapel, neck: (p: Pen) => neck(p,portrait),
  };
  tiles.forEach((name,i) => {
    ctx.save();
    ctx.translate(i%grid*unit,Math.floor(i/grid)*unit);
    ctx.beginPath();
    ctx.rect(0,0,unit,unit);
    ctx.clip();
    ctx.scale(unit/1024,unit/1024);
    draw[name](ctx);
    ctx.restore();
  });
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  return texture;
}
