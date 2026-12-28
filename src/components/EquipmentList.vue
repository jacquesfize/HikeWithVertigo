<script setup lang="ts">
import type { EquipmentStretch } from '@/core/equipment'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import EquipmentIcon from './EquipmentIcon.vue'

const store = useTrek()
const { t, place } = useFormat()
/** Shows the place on the map and the profile. */
const middle = (e: EquipmentStretch) => (e.start + e.end) >> 1
const show = (e: EquipmentStretch | null) => { store.hovered = e && middle(e) }
</script>

<template>
  <section aria-labelledby="equipment-title">
    <h3 id="equipment-title" class="font-bold">{{ t('equipmentList.title') }}</h3>
    <p v-if="!store.equipment.length" class="text-sm">{{ t('equipmentList.none') }}</p>
    <ul v-else class="relative mt-1.5 flex flex-wrap gap-1.5 p-1 lg:max-h-32 lg:overflow-y-auto">
      <li v-for="e in store.equipment" :key="`${e.kind}-${e.start}`">
        <button
          type="button" class="item" @click="store.visit(middle(e))" @focus="show(e)" @blur="show(null)"
          @pointerenter="show(e)" @pointerleave="$event.pointerType === 'mouse' && show(null)"
        >
          <EquipmentIcon :kind="e.kind" />
          <span><b class="first-letter:uppercase inline-block">{{ t(`equipment.${e.kind}`) }}</b> {{ place(e) }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.25rem;
  padding: 0.25rem 0.625rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius);
  font-size: 0.875rem;
  text-align: left;
}
.item:hover { border-color: var(--color-primary-dark); background: var(--color-ground); }
</style>
