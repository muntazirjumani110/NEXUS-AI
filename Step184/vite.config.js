import base from '../vite.config.js'
import { randomBytes } from 'node:crypto'

// ==========================================
// NEXUS AI STEP 18.4
// Manual Chrome Login
// Secure Local Browser Session
// Tailscale Mobile Camera Support
// ==========================================

const key = process.env.LOCAL_FACE_SESSION

delete process.env.LOCAL_FACE_SESSION

if (!key) {
  throw Error('Launch with Step184/START.cmd')
}

// Same localhost address for existing student records

const origin = 'http://localhost:5173'

// Tailscale mobile camera hostname

const tailscaleHost = process.env.LOCAL_MOBILE_CAMERA_HOST || 'nexus-camera.example.invalid'

// Generate a secure one-time login ticket

let ticket = randomBytes(32).toString('hex')

// Generate a private browser session

const session = randomBytes(32).toString('hex')

const local = {

  name: 'nexus-local-session',

  enforce: 'pre',

  configureServer(server) {

    // ==========================================
    // MANUAL GOOGLE CHROME LOGIN
    // ==========================================

    server.httpServer.once('listening', () => {

      console.log('')
      console.log('==========================================')
      console.log('       NEXUS AI STEP 18.4 READY')
      console.log('==========================================')
      console.log('')
      console.log('NEXUS PRIVATE LOGIN')
      console.log('')
      console.log(origin + '/#unlock-' + ticket)
      console.log('')
      console.log('Copy this complete link into Google Chrome')
      console.log('Use your existing Chrome profile')
      console.log('Do not share this private link')
      console.log('')
      console.log('==========================================')
      console.log('       MOBILE CAMERA CONNECTION')
      console.log('==========================================')
      console.log('')
      console.log('iPhone / Android Camera Address')
      console.log('')
      console.log('https://' + tailscaleHost + '/')
      console.log('')
      console.log('Use Mobile Camera Connect to generate QR')
      console.log('Tailscale must be connected')
      console.log('')
      console.log('==========================================')
      console.log('')

    })

    // ==========================================
    // SECURE LOCAL API MIDDLEWARE
    // ==========================================

    server.middlewares.use((req, res, next) => {

      const h = req.headers

      const deny = () => {

        res.statusCode = 403

        res.end(
          'Open the private localhost link printed by Step184/START.cmd'
        )

      }

      // ==========================================
      // ONE-TIME BROWSER AUTHORIZATION
      // ==========================================

      if (req.url === '/local-session') {

        if (
          h.host !== 'localhost:5173' ||
          h.origin !== origin ||
          req.method !== 'POST' ||
          !ticket ||
          h['x-unlock'] !== ticket
        ) {
          return deny()
        }

        // Prevent reuse of the login ticket

        ticket = null

        // Save the authorized browser session

        res.setHeader(
          'Set-Cookie',
          'nx184=' + session +
          '; HttpOnly; SameSite=Strict; Path=/api'
        )

        res.statusCode = 204

        return res.end()

      }

      // Remove manually supplied face admin keys

      delete h['x-face-admin']

      // ==========================================
      // FACE RECOGNITION API PROTECTION
      // ==========================================

      if (h['x-local-face']) {

        if (
          h.host !== 'localhost:5173' ||
          h['sec-fetch-site'] !== 'same-origin' ||
          (h.origin && h.origin !== origin) ||
          !h.cookie?.split(/; */).includes('nx184=' + session) ||
          !/^\/api\/(walk\/|face\/enroll|face\/(identify|auto-sync)$|qr-demo\/(issue|claim|commit)$)/.test(req.url)
        ) {
          return deny()
        }

        // Authorize the backend request

        h['x-face-admin'] = key

        // Keep browser session cookies away from backend

        delete h.cookie

      }

      next()

    })

  },

  // ==========================================
  // INITIALIZE BROWSER AUTHORIZATION
  // ==========================================

  transformIndexHtml() {

    return [

      {

        tag: 'script',

        injectTo: 'head-prepend',

        children: `

          window.nexus184Launch = true;

          if (
            location.origin === 'http://localhost:5173' &&
            location.hash.startsWith('#unlock-')
          ) {

            const t = location.hash.slice(8);

            history.replaceState(null, '', '/');

            fetch('/local-session', {

              method: 'POST',

              headers: {
                'X-Unlock': t
              }

            })

            .then(r => {

              if (!r.ok) {

                alert(
                  'Restart Step184 and open the new private login link in Google Chrome.'
                );

              } else {

                console.log(
                  'NEXUS AI browser authorized successfully.'
                );

              }

            })

            .catch(() => {

              alert(
                'NEXUS AI local authorization failed. Check your server.'
              );

            });

          }

        `

      }

    ]

  }

}

// ==========================================
// FINAL VITE CONFIGURATION
// ==========================================

export default {

  ...base,

  // Keep terminal login link visible

  clearScreen: false,

  server: {

    // Preserve existing API proxy, WebSocket,
    // AI Studio and file protection settings

    ...base.server,

    // Keep Vite on the local laptop

    host: '127.0.0.1',

    port: 5173,

    strictPort: true,

    // Disable automatic Microsoft Edge opening

    open: false,

    // ==========================================
    // TAILSCALE IPHONE AND ANDROID SUPPORT
    // ==========================================

    allowedHosts: [

      ...(Array.isArray(base.server?.allowedHosts)
        ? base.server.allowedHosts
        : []),

      tailscaleHost

    ]

  },

  // Preserve React and existing Vite plugins

  plugins: [

    local,

    ...base.plugins

  ]

}