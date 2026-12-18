require('dotenv').config({ path: '../.env' })
const baseUrl = process.env.BASE_URL || ''


// Bound to 0.0.0.0, Nuxt reports the container-internal interface IP as
// its listen URL - unreachable from the host. Rewrite the reported URL
// only: the bind stays 0.0.0.0 so container port forwarding keeps working.
const localhostListenURL = function () {
  this.nuxt.hook('listen', (server, listener) => {
    listener.host = 'localhost'
    listener.url = `http://localhost:${listener.port}/`
  })
}

// A production build compiles the auth module in or leaves it out. This
// records the client ID a build was made with, so `npm run start` can tell a
// build made before the ID was set, changed or removed, and make it again.
const recordAuthClientId = function () {
  this.nuxt.hook('build:done', () => {
    require('fs').writeFileSync(
      require('path').join(this.options.buildDir, 'druxt-auth-client-id'),
      process.env.OAUTH_CLIENT_ID || ''
    )
  })
}

export default {
  target: process.env.NUXT_TARGET,

  // Nuxt 2 defaults to binding 'localhost' (loopback only), which is not
  // reachable through devcontainer/DevPod port forwarding - the forwarded
  // port maps to the container's network interface, not its loopback.
  // https://v2.nuxt.com/docs/configuration-glossary/configuration-server/
  server: {
    host: process.env.HOST || '0.0.0.0',
    port: process.env.PORT || 3000
  },

  // Global page headers: https://go.nuxtjs.dev/config-head
  head: {
    title: 'quickstart-druxt-site',
    htmlAttrs: {
      lang: 'en'
    },
    meta: [
      { charset: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { hid: 'description', name: 'description', content: '' },
      { name: 'format-detection', content: 'telephone=no' }
    ],
    link: [
      { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }
    ]
  },

  // Global CSS: https://go.nuxtjs.dev/config-css
  css: [
  ],

  // Plugins to run before rendering page: https://go.nuxtjs.dev/config-plugins
  plugins: [
  ],

  // Auto import components: https://go.nuxtjs.dev/config-components
  components: true,

  // Modules for dev and build (recommended): https://go.nuxtjs.dev/config-modules
  buildModules: [
    // https://go.nuxtjs.dev/eslint
    '@nuxtjs/eslint-module',
    recordAuthClientId
  ],

  // Modules: https://go.nuxtjs.dev/config-modules
  //
  // Druxt belongs in `modules`, NOT `buildModules`: Nuxt 2 does not load
  // buildModules on `nuxt start`, so anything runtime the module
  // registers - the @nuxtjs/proxy serverMiddleware behind
  // `druxt.proxy.api`, the axios defaults - silently vanishes from
  // production. The visible symptom: client-side /jsonapi requests get
  // the app's own HTML shell back, and hydration wipes the SSR-rendered
  // menus. Matches the druxt.js monorepo's own example placement.
  //
  // druxt-auth is left out until .env has an OAuth consumer: it refuses to
  // load without a client ID, and a site that only reads from Drupal has no
  // need of one.
  modules: [
    ...(process.env.OAUTH_CLIENT_ID
      ? [['druxt-auth', { clientId: process.env.OAUTH_CLIENT_ID }]]
      : []),
    'druxt-site',
    localhostListenURL
  ],

  // DruxtJS: https://druxtjs.org
  druxt: {
    // The baseUrl of the Druxt enabled Drupal JSON:API server.
    baseUrl,

    // Set the JSON:API endpoint, `/jsonapi` by default.
    // endpoint: '/jsonapi'

    // Server cache; https://druxtjs.org/modules/druxt
    // In production the server keeps the JSON:API index and menus for as long
    // as Drupal's page cache max-age allows. It is off under `nuxt dev`, and
    // `cache: false` turns it off everywhere.
    cache: {
      // Turns on `POST /_druxt/cache/clear`, for Drupal to call when content
      // changes. Send the secret in an `X-Druxt-Secret` header.
      secret: process.env.DRUXT_CACHE_SECRET
    },

    // DruxtEntity module settings; https://druxtjs.org/modules/entity
    entity: {
      // Disable the deprecated DruxtField components.
      components: { fields: false },

      query: {
        // Enable Drupal display mode schema based filtering of the JSON:API
        // resource to reduce query size.
        // schema: true,
      },
    },

    // DruxtMenu module settings; https://druxtjs.org/modules/menu
    menu: {
      // Disable JSON:API Menu Items support. Enabled by the DruxtSite module.
      // jsonApiMenuItems: false
    },

    // Druxt proxy settings.
    proxy: {
      // Proxy the JSON:API request via the Nuxt proxy to prevent CORS issues.
      api: true

      // Proxy the Drupal files system, using `sites/default/files` by default.
      // Disable the proxy, or set a specific site to proxy.
      // files: 'domain.tld'
    },

    // DruxtRouter module settings; https://druxtjs.org/modules/router
    router: {
      // The DruxtRouter page middleware resolves the route before the page
      // renders, so a missing path answers 404 and the page title is in the
      // server's HTML. Experimental: set it to false for Full Static builds
      // without a live Drupal backend, and the fetch hook gets the route instead.
      middleware: true

      // Disable the wildcard router, which is enabled by default in the
      // DruxtSite module. This allows more fine grained control over your
      // routing.
      // wildcard: false
    },

    // DruxtSchema module settings; https://druxtjs.org/modules/schema
    schema: {
      // Regenerate a schema on the Nuxt server when a page first needs it, so
      // a display changed in Drupal shows without a rebuild. Held until the
      // next cache clear; under `nuxt dev` every request regenerates.
      refresh: true
    },

    // DruxtSite module settings; https://druxtjs.org/modules/site
    site: {
      // Disable the DruxtSite default layout.
      // layout: false,

      // Set the backend theme for DruxtBlock layouts.
      theme: 'olivero'
    },

    // DruxtViews module settings; https://druxtjs.org/modules/views
    views: {
      query: {
        // Filter the View results using the Views bundle filter, if available.
        // This reduces requests to just ID and type, and can be done manually
        // if the bundle filter has not been set in Drupal.
        bundleFilter: true,
      }
    }
  },

  // Build Configuration: https://go.nuxtjs.dev/config-build
  build: {
  }
}
