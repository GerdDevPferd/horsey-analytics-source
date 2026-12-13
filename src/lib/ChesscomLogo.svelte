<script lang="ts">
  // Zeichen für Chess.com (Leon 13.12.: Logos statt Namen): ein schlichter, selbst gezeichneter Bauer in Chess.com-Grün.
  // Das echte Chess.com-Logo ist eine Marke; die Markendateien sind von hier nicht erreichbar, darum nur ein Hinweiszeichen.
  let { size = 16 }: { size?: number } = $props();
</script>

<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" class="cc-logo">
  <circle cx="12" cy="6" r="3.6" fill="#81b64c" />
  <path fill="#81b64c" d="M8.6 10.6h6.8l-1.1 1.6c.4 2.3 1.4 4.3 3 5.8v1.2H6.7V18c1.6-1.5 2.6-3.5 3-5.8z" />
  <rect x="5.2" y="19.6" width="13.6" height="2.6" rx="1" fill="#81b64c" />
</svg>

<style>
  .cc-logo {
    display: inline-block;
    vertical-align: -0.15em;
  }
</style>
