<template>
  <div v-if="signInReady">Redirecting...</div>
  <div v-else>
    Sign-in is not set up. Set <code>OAUTH_CLIENT_ID</code> in <code>.env</code>
    to the client ID of an OAuth consumer on the backend, then start the site
    again.
  </div>
</template>

<script>
export default {
  computed: {
    // Without OAUTH_CLIENT_ID the auth module is not loaded, so $auth is
    // not defined. Read here rather than in the template, where Vue warns
    // about a property it cannot find on the instance.
    signInReady() {
      return Boolean(this.$auth)
    }
  },

  // mounted() runs in the browser only. loginWith() sends the browser to
  // the backend's authorize page, and on the server auth-next fails with
  // "window is not defined".
  mounted() {
    if (this.signInReady) {
      this.$auth.loginWith('drupal-authorization_code')
    }
  }
}
</script>
