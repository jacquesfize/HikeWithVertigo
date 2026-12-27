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
.segmented { display: flex; min-width: 0; padding: 2px; border-radius: 1.375rem; }
label { position: relative; flex: 1 1 auto; cursor: pointer; }
span {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 2.5rem;
  padding: 0.25rem 0.875rem;
  border-radius: 1.25rem;
  font-weight: 600;
  line-height: 1.15;
  text-align: center;
  transition: background-color 0.2s, color 0.2s;
}
label:hover span { background: rgb(18 90 104 / 0.1); }
input:checked + span {
  background: var(--color-lake-deep);
  color: #fff;
  box-shadow: inset 1px 1.5px 1px -0.5px rgb(255 255 255 / 0.6), inset -1px -1.5px 1px -0.5px rgb(255 255 255 / 0.3);
}
input:focus-visible + span { outline: 3px solid var(--color-lake-deep); outline-offset: 2px; }
</style>
