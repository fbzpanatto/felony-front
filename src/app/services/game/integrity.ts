import { computed, type Signal } from '@angular/core';

export function integrity(hp: Signal<number>, maxHp: Signal<number>) {
  const hpPercentage = computed(() => hp() / maxHp() * 100);
  const isHpCritical = computed(() => hpPercentage() < 35);
  const hpColor = computed(() => hpPercentage() < 30 ? '#ff2b2b' : hpPercentage() < 60 ? '#ffd23f' : '#3dff9e');
  return { hpPercentage, isHpCritical, hpColor };
}
