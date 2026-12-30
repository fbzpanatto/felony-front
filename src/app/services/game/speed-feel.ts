import { computed, signal } from '@angular/core';
import { dev } from './dev-trials';

interface Item<Key extends string = string> { key: Key; label: string; hint?: string; max?: number; start?: number; unit?: string; step?: number }
interface Group<Id extends string = string, Key extends string = string> { id: Id; name: string; hint?: string; off?: boolean; items: readonly Item<Key>[] }

/** Every slider of the speed trial. It starts at the level chosen by eye and ear, 100% unless `start` says otherwise; 0% switches the effect off. */
const LIST = [
  { id: 'range', name: 'Faixa de velocidade', hint: 'Vale para câmera, borrão, linhas e poeira', items: [
    { key: 'from', label: 'Começa em', start: 80, max: 120, unit: ' km/h' },
    { key: 'full', label: 'Força total em', start: 200, max: 260, unit: ' km/h' },
  ] },
  { id: 'camera', name: 'Câmera · tecla 3', items: [
    { key: 'fov', label: 'Campo de visão abre', hint: 'Quanto mais rápido, mais a tela abre' },
    { key: 'pull', label: 'Carro se afasta', hint: 'Distância que cresce com a velocidade' },
    { key: 'launch', label: 'Carro foge ao acelerar', hint: 'Arrancada, puxada e nitro' },
    { key: 'brake', label: 'Carro chega perto ao frear' },
    { key: 'low', label: 'Câmera mais baixa' },
    { key: 'lean', label: 'Inclina na curva' },
  ] },
  { id: 'shake', name: 'Tremor · tecla 3', items: [
    { key: 'shakeSpeed', label: 'Velocidade alta' },
    { key: 'shakeLaunch', label: 'Arrancada, puxada e nitro' },
    { key: 'shakeBrake', label: 'Freada' },
    { key: 'shakeGear', label: 'Troca de marcha' },
    { key: 'shakeHit', label: 'Batida, raspão e pouso' },
  ] },
  { id: 'seat', name: 'Câmera de dentro · teclas 4 e 5', items: [
    { key: 'seatHit', label: 'Impacto na batida', hint: 'A cabeça é jogada na direção da batida' },
    { key: 'seatForce', label: 'Cabeça balança', hint: 'Freada, arrancada e curva' },
    { key: 'seatShake', label: 'Tremor' },
  ] },
  { id: 'revs', name: 'Tremor do motor cortando giro', hint: 'Começa junto com o RATATATA do motor no limite', items: [
    { key: 'revShake', label: 'Força · tecla 3', start: 105, max: 300 },
    { key: 'revSeat', label: 'Força · teclas 4 e 5', start: 105, max: 300 },
    { key: 'revFrom', label: 'Começa em', hint: 'Vale para o som e a câmera, com o motor forçado', start: 85, max: 100, unit: '% do giro' },
    { key: 'revRate', label: 'Rapidez', hint: 'Poucas batidas pesam mais, muitas viram vibração', start: 15, max: 30, unit: ' por segundo' },
  ] },
  { id: 'crash', name: 'Batida', items: [
    { key: 'jolt', label: 'Tranco da câmera', hint: 'A câmera é jogada para o lado da batida' },
    { key: 'daze', label: 'Desnorteio na tela', hint: 'Visão dupla, borrada e escura' },
    { key: 'dazeSound', label: 'Som abafado e zumbido' },
    { key: 'dazeTime', label: 'Duração do desnorteio' },
  ] },
  { id: 'tunnel', name: 'Borrão em túnel', hint: 'O meio fica limpo, os lados borram', items: [
    { key: 'blur', label: 'Força do borrão' },
    { key: 'blurClear', label: 'Tamanho da área limpa' },
  ] },
  { id: 'lines', name: 'Listras de velocidade', items: [
    { key: 'lines', label: 'Quantidade', start: 200 },
    { key: 'linesAlpha', label: 'Opacidade', start: 20 },
    { key: 'linesReach', label: 'Comprimento' },
    { key: 'linesTone', label: 'Cor: 0 preto, 100 branco', start: 0, max: 100, unit: '%' },
    { key: 'linesSoft', label: 'Desfoque das listras', start: 200 },
  ] },
  { id: 'wheels', name: 'Rodas girando', items: [
    { key: 'wheelSpin', label: 'Tração dispara no drift', hint: 'Dianteira, traseira ou as quatro, conforme o carro', max: 300 },
    { key: 'wheelBlur', label: 'Raios borrados', hint: 'Quanto mais a roda gira, mais ela vira um disco' },
  ] },
  { id: 'sparks', name: 'Faíscas', items: [
    { key: 'sparks', label: 'Quantidade', max: 300 },
    { key: 'sparksGlow', label: 'Brilho' },
    { key: 'sparksReach', label: 'Voam mais longe' },
  ] },
  { id: 'flame', name: 'Fogo do escape', hint: 'Sai junto com o pipoco, nos carros que têm esse som', items: [
    { key: 'flame', label: 'Tamanho do fogo', max: 300 },
    { key: 'flameTime', label: 'Duração', max: 300 },
    { key: 'flameSparks', label: 'Faíscas do escape', start: 210, max: 300 },
    { key: 'flameFlash', label: 'Clarão à noite', hint: 'Ilumina o chão e a traseira por um instante', start: 200, max: 300 },
  ] },
  { id: 'brake', name: 'Freio', hint: 'Este muda a direção do carro. Fora de 100%, a corrida não vai para o ranking', items: [
    { key: 'footBrake', label: 'Força do freio', start: dev ? 70 : 100, max: 100, unit: '%' },
  ] },
  { id: 'air', name: 'Partículas no ar', items: [
    { key: 'dust', label: 'Poeira' },
    { key: 'leaves', label: 'Folhas', start: 140 },
    { key: 'airAlpha', label: 'Opacidade' },
    { key: 'airSize', label: 'Tamanho' },
  ] },
  { id: 'rain', name: 'Chuva', hint: 'Só visual e som: não muda a aderência', off: true, items: [
    { key: 'rain', label: 'Quantidade de pingos' },
    { key: 'rainAlpha', label: 'Opacidade dos pingos' },
    { key: 'rainLens', label: 'Gotas na tela' },
    { key: 'rainWet', label: 'Reflexo no asfalto molhado' },
    { key: 'rainSky', label: 'Céu fechado e névoa' },
    { key: 'rainSpray', label: 'Água levantada pelos pneus' },
    { key: 'rainSound', label: 'Som da chuva' },
  ] },
  { id: 'storm', name: 'Raios e trovões', hint: 'Só com a chuva ligada. O som chega depois do clarão, conforme a distância', items: [
    { key: 'thunderRate', label: 'Trovões na chuva normal', start: 6, max: 30, unit: ' por minuto', step: 1 },
    { key: 'pourRate', label: 'Trovões na chuva torrencial', start: 12, max: 30, unit: ' por minuto', step: 1 },
    { key: 'thunder', label: 'Volume do trovão', start: 300, max: 300 },
    { key: 'flash', label: 'Clarão do raio', hint: 'Acende o céu, o chão e o risco do raio', start: 180 },
  ] },
  { id: 'slide', name: 'Motor no drift', hint: 'Cresce com o ângulo e a velocidade. Só o som muda', items: [
    { key: 'slideVolume', label: 'Motor mais alto', hint: 'Com um tranco extra quando o carro solta' },
    { key: 'slideForce', label: 'Motor forçando', hint: 'Som de pé embaixo mesmo aliviando' },
    { key: 'slideRevs', label: 'Giro sobe' },
    { key: 'slideGrit', label: 'Ronco rasgado' },
    { key: 'slideBass', label: 'Peso grave' },
    { key: 'slidePops', label: 'Estouros do escape' },
    { key: 'slideAngle', label: 'Força total em ângulo de', start: 30, max: 80, unit: '°' },
    { key: 'slideSpeed', label: 'Força total em', start: 70, max: 180, unit: ' km/h' },
  ] },
  { id: 'scream', name: 'Motor gritando', hint: 'Igual em carro forte ou fraco. Só o som muda', items: [
    { key: 'scream', label: 'Grito do motor', max: 300 },
    { key: 'screamRough', label: 'Motor quase quebrando', hint: 'O ronco treme e raspa' },
    { key: 'screamCut', label: 'Cortando giro', hint: 'Bate no limitador e estoura' },
    { key: 'screamGrip', label: 'Grita também sem drift', hint: 'Pé embaixo com o giro lá em cima' },
  ] },
  { id: 'gear', name: 'Som da troca de marcha', items: [
    { key: 'gearBang', label: 'Estouro do escape', max: 300 },
    { key: 'gearClunk', label: 'Pancada do câmbio', max: 300 },
    { key: 'gearCut', label: 'Corte do motor', hint: 'O silêncio curto que faz o estouro aparecer', max: 110 },
  ] },
  { id: 'wind', name: 'Som do vento', items: [
    { key: 'wind', label: 'Volume geral' },
    { key: 'windFrom', label: 'Começa em', start: 45, max: 150, unit: ' km/h' },
    { key: 'windLow', label: 'Grave', hint: 'O peso do ar batendo no carro' },
    { key: 'windHigh', label: 'Agudo', hint: 'O chiado do ar na lataria' },
    { key: 'windWhistle', label: 'Assobio', hint: 'Fresta do vidro, só em alta velocidade' },
    { key: 'windGust', label: 'Rajadas' },
    { key: 'windSide', label: 'Muda de lado no drift' },
  ] },
  { id: 'passing', name: 'Som do que passa', items: [
    { key: 'whooshCar', label: 'Carros' },
    { key: 'whooshSide', label: 'Mureta, poste, muro e túnel' },
    { key: 'roll', label: 'Pneu rolando no piso' },
  ] },
] as const satisfies readonly Group[];

export type FeelKey = typeof LIST[number]['items'][number]['key'];
export type FeelGroup = typeof LIST[number]['id'];
export const FEEL_GROUPS: readonly Group<FeelGroup, FeelKey>[] = LIST;
type Levels = Record<FeelKey, number>;
interface Saved { on: boolean; downpour: boolean; groups: Record<FeelGroup, boolean>; levels: Levels }

const STORE = 'game_dev_speed_feel';
const items = FEEL_GROUPS.flatMap(group => group.items.map(item => ({ ...item, group: group.id })));

export const startOf = (item: Item): number => item.start ?? 100;
export const maxOf = (item: Item): number => item.max ?? 200;

export function feelDefaults(): Saved {
  return {
    on: true,
    downpour: false,
    groups: Object.fromEntries(FEEL_GROUPS.map(({ id, off }) => [id, !off])) as Saved['groups'],
    levels: Object.fromEntries(items.map(item => [item.key, startOf(item)])) as Levels,
  };
}

/** Keeps only what is still a valid slider, so an old save never breaks a new list. */
export function readFeel(raw: string | null): Saved {
  const saved = feelDefaults();
  if (!raw) return saved;
  try {
    const old = JSON.parse(raw) as Partial<Saved>;
    saved.downpour = old.downpour === true;
    // Players choose the rain. The other sliders, the brake above all, belong to the DEV panel.
    if (!dev) {
      saved.groups.rain = old.groups?.rain === true;
      return saved;
    }
    if (typeof old.on === 'boolean') saved.on = old.on;
    for (const { id } of FEEL_GROUPS) if (typeof old.groups?.[id] === 'boolean') saved.groups[id] = old.groups[id];
    for (const item of items) {
      const level = old.levels?.[item.key];
      if (typeof level === 'number' && Number.isFinite(level)) saved.levels[item.key] = Math.min(maxOf(item), Math.max(0, level));
    }
  } catch {
    return feelDefaults();
  }
  return saved;
}

function stored(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
}

/** Sliders of the DEV panel. The published game runs them all at their starting level. */
export const speedFeel = signal(readFeel(stored()));

const live = computed(() => {
  const { on, groups: open, levels } = speedFeel();
  const out = {} as Levels;
  for (const item of items) out[item.key] = item.unit ? levels[item.key] : on && open[item.group] ? levels[item.key] / 100 : 0;
  return out;
});

/** Levels in use now: 1 is 100% and 0 is off. Sliders with a unit keep their own number. */
export const feel = (): Readonly<Levels> => live();
export const feelOn = (): boolean => speedFeel().on;
/** The heavy kind of rain: a wall of water and thunder all the time. */
export const downpour = (): boolean => speedFeel().downpour;

export const RAINS = [{ id: 'off', name: 'Desligada' }, { id: 'rain', name: 'Normal' }, { id: 'pour', name: 'Torrencial' }] as const;
export type Rain = typeof RAINS[number]['id'];
export const rainNow = (): Rain => !speedFeel().groups.rain ? 'off' : downpour() ? 'pour' : 'rain';
export const setRain = (rain: Rain): void => changeFeel(saved => ({ ...saved, downpour: rain === 'pour', groups: { ...saved.groups, rain: rain !== 'off' } }));

export function changeFeel(change: (saved: Saved) => Saved): void {
  speedFeel.update(change);
  try {
    localStorage.setItem(STORE, JSON.stringify(speedFeel()));
  } catch { /* the trial still works without storage */ }
}

/** The list the owner pastes back into the chat. */
export function feelReport(saved = speedFeel()): string {
  const lines = FEEL_GROUPS.map(group => {
    const levels = group.items.map(item => {
      const level = saved.levels[item.key];
      return `  ${item.label}: ${level}${item.unit ?? '%'}${level === startOf(item) ? '' : ' (mudei)'}`;
    });
    return `${group.name}${group.id === 'rain' && saved.downpour ? ' torrencial' : ''}${saved.groups[group.id] ? '' : ' [desligado]'}\n${levels.join('\n')}`;
  });
  return `Ajustes de velocidade${saved.on ? '' : ' [tudo desligado]'}\n\n${lines.join('\n\n')}`;
}
