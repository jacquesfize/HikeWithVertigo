<script setup lang="ts" generic="T extends string">
import { useId } from 'vue'

defineProps<{ legend: string; options: { value: T; label: string }[] }>()
const model = defineModel<T>({ required: true })
const name = useId()
</script>

<template>
  <fieldset class="segmented">
    <legend class="sr-only">{{ legend }}</legend>
    <label v-for="o in options" :key="o.value">
      <input type="radio" class="sr-only" :name="name" :value="o.value" :checked="model === o.value" @change="model = o.value" />
      <span>{{ o.label }}</span>
    </label>
  </fieldset>
</template>

<style scoped>
.segmented { display: flex; min-width: 0; padding: 2px; gap: 2px; border-radius: var(--radius); }
label { position: relative; flex: 1 1 auto; cursor: pointer; }
span {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 2.5rem;
  padding: 0.25rem 0.875rem;
  border-radius: 3px;
  font-weight: 600;
  line-height: 1.15;
  text-align: center;
  transition: background-color 0.2s, color 0.2s;
}
label:hover input:not(:checked) + span { background: var(--color-ground); }
label:active input:not(:checked) + span { background: var(--color-line); }
input:checked + span {
  background: var(--color-primary);
  color: #fff;
  font-weight: 750;
}
@media (pointer: coarse) { span { min-height: 2.75rem; } }
input:focus-visible + span { outline: 3px solid var(--color-primary-dark); outline-offset: 2px; }
</style>
