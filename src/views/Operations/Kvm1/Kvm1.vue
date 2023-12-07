<template>
  <b-container fluid="xl">
    <page-title />
    <div class="terminal-container">
      <kvm1-console :is-full-window="false" />
    </div>
  </b-container>
</template>

<script>
import PageTitle from '@/components/Global/PageTitle';
import Kvm1Console from './Kvm1Console';

export default {
  name: 'Kvm1',
  components: { PageTitle, Kvm1Console },
};
</script>

<style scoped>
.terminal-container {
  width: 100%;
}
</style>
