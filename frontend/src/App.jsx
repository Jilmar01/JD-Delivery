
import { useCallback, useEffect, useState } from 'react'
import Login from './Login'
import EncabezadoApp from './components/EncabezadoApp'
import PortalCliente from './components/PortalCliente'
import PanelRepartidor from './components/PanelRepartidor'
import PanelAdministrativo from './pages/PanelAdministrativo'
import PanelMonitoreo from './pages/PanelMonitoreo'
import PanelUsuarios from './pages/PanelUsuarios'
import NotificacionesProvider from './context/NotificacionesProvider'
import ChatPedido from './components/ChatPedido'
import AvisoNotificacion from './components/AvisoNotificacion'

// Todas las rutas autenticadas usan la interfaz clara.
const CLARO = ['CLIENTE', 'REPARTIDOR', 'ADMIN']
const CLAVE_SESION = 'jd-delivery-sesion'

function leerSesion() {
  try {
    const guardada = localStorage.getItem(CLAVE_SESION)
    const usuarioGuardado = guardada ? JSON.parse(guardada) : null
    if (
      usuarioGuardado?.token &&
      ['CLIENTE', 'REPARTIDOR', 'ADMIN'].includes(usuarioGuardado.rol)
    ) return usuarioGuardado
  } catch {
    localStorage.removeItem(CLAVE_SESION)
  }
  return null
}

function rutaPorRol(rol) {
  if (rol === 'CLIENTE') return '/customer'
  if (rol === 'REPARTIDOR') return '/delivery'
  if (rol === 'ADMIN') return '/admin'
  return '/login'
}

function seccionInicial(rol) {
  if (rol === 'ADMIN') return 'pedidos-admin'
  if (rol === 'REPARTIDOR') return 'panel'
  return 'inicio'
}

const RUTAS_CONOCIDAS = ['/login', '/customer', '/client', '/delivery', '/admin']

function normalizarRuta(ruta) {
  const limpia = ruta.replace(/\/+$/, '') || '/'
  return limpia === '/client' ? '/customer' : limpia
}

function VistaPorRol({
  usuario,
  alCerrarSesion,
  headerSection,
  onHeaderSectionChange,
  onDisponibilidadChange,
}) {
  switch (usuario.rol) {
    case 'CLIENTE':
      return (
        <PortalCliente
          usuario={usuario}
          headerSection={headerSection}
          onHeaderSectionChange={onHeaderSectionChange}
          alCerrarSesion={alCerrarSesion}
        />
      )
    case 'REPARTIDOR':
      return (
        <PanelRepartidor
          usuario={usuario}
          alCerrarSesion={alCerrarSesion}
          onDisponibilidadChange={onDisponibilidadChange}
        />
      )
    case 'ADMIN':
      if (headerSection === 'monitoreo' && usuario.token) {
        return <PanelMonitoreo usuario={usuario} alCerrarSesion={alCerrarSesion} />
      }
      if (headerSection === 'usuarios' && usuario.token) {
        return <PanelUsuarios usuario={usuario} alCerrarSesion={alCerrarSesion} />
      }
      return <PanelAdministrativo usuario={usuario} />
    default:
      return (
        <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <p
            role="alert"
            className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400"
          >
            Tu rol ({usuario.rol}) no tiene una vista disponible.
          </p>
        </main>
      )
  }
}

function App() {
  const esDemoAdmin =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get('demo') === 'admin'
  const [usuario, setUsuario] = useState(() =>
    leerSesion() || (esDemoAdmin
      ? {
          nombre: 'Administrador (demo)',
          correo: 'demo@jd-delivery.local',
          rol: 'ADMIN',
          token: 'demo',
          demo: true,
        }
      : null)
  )
  const [mensajeSesion, setMensajeSesion] = useState('')
  const [ruta, setRuta] = useState(() => normalizarRuta(window.location.pathname))
  const [seccionHeader, setSeccionHeader] = useState(() => seccionInicial(usuario?.rol))
  // Al cambiar de rol (otro inicio de sesión) se vuelve a la sección inicial de ese rol
  const [rolAnterior, setRolAnterior] = useState(usuario?.rol)
  if (rolAnterior !== usuario?.rol) {
    setRolAnterior(usuario?.rol)
    setSeccionHeader(seccionInicial(usuario?.rol))
  }
  const [disponibilidadRepartidor, setDisponibilidadRepartidor] = useState(undefined)

  const navegar = useCallback((destino, reemplazar = false) => {
    destino = normalizarRuta(destino)
    if (window.location.pathname !== destino) {
      window.history[reemplazar ? 'replaceState' : 'pushState']({}, '', destino)
    }
    setRuta(destino)
  }, [])

  const navegarDesdeHeader = useCallback((seccion, destino) => {
    setSeccionHeader(seccion)
    if (usuario?.rol !== 'CLIENTE' && destino) {
      requestAnimationFrame(() => {
        document.getElementById(destino)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }
  }, [usuario?.rol])

  useEffect(() => {
    const alCambiarRuta = () => setRuta(normalizarRuta(window.location.pathname))
    window.addEventListener('popstate', alCambiarRuta)
    return () => window.removeEventListener('popstate', alCambiarRuta)
  }, [])

  useEffect(() => {
    function sincronizarSesion(evento) {
      if (evento.key !== CLAVE_SESION) return
      if (!evento.newValue) {
        setUsuario(null)
        navegar('/login', true)
        return
      }
      try {
        const usuarioNuevo = JSON.parse(evento.newValue)
        if (usuarioNuevo?.token && ['CLIENTE', 'REPARTIDOR', 'ADMIN'].includes(usuarioNuevo.rol)) {
          setUsuario(usuarioNuevo)
          navegar(rutaPorRol(usuarioNuevo.rol), true)
        }
      } catch {
        localStorage.removeItem(CLAVE_SESION)
      }
    }
    window.addEventListener('storage', sincronizarSesion)
    return () => window.removeEventListener('storage', sincronizarSesion)
  }, [navegar])

  useEffect(() => {
    if (usuario?.token && !usuario.demo && !usuario.modoDemostracion) {
      localStorage.setItem(CLAVE_SESION, JSON.stringify(usuario))
    } else {
      localStorage.removeItem(CLAVE_SESION)
    }
  }, [usuario])

  // La ruta que corresponde a la sesión: si la URL no coincide, se muestra la correcta
  // y solo se corrige la barra de direcciones (sin un render extra).
  const esperada = usuario ? rutaPorRol(usuario.rol) : '/login'
  const rutaActual = RUTAS_CONOCIDAS.includes(ruta) && normalizarRuta(ruta) === esperada ? ruta : esperada

  useEffect(() => {
    if (window.location.pathname !== rutaActual) {
      window.history.replaceState({}, '', rutaActual)
    }
  }, [rutaActual])

  const alCerrarSesionPorExpiracion = useCallback((mensaje) => {
    setMensajeSesion(
      mensaje || 'La sesión expiró. Inicia sesión nuevamente.'
    )
    setUsuario(null)
    localStorage.removeItem(CLAVE_SESION)
    navegar('/login', true)
  }, [navegar])

  if (!usuario || rutaActual === '/login') {
    return (
      <Login
        avisoSesion={mensajeSesion}
        alIniciarSesion={(usuarioAutenticado) => {
          setMensajeSesion('')
          setUsuario(usuarioAutenticado)
          navegar(rutaPorRol(usuarioAutenticado.rol), true)
        }}
      />
    )
  }

  return (
    <NotificacionesProvider key={usuario.token} usuario={usuario}>
    <div
      className={`min-h-screen ${
        CLARO.includes(usuario.rol)
          ? 'bg-slate-50 text-slate-900'
          : 'bg-[#09090B] text-zinc-100'
      }`}
    >
      <EncabezadoApp
        usuario={usuario}
        seccionActiva={seccionHeader}
        onNavegar={navegarDesdeHeader}
        disponibilidad={usuario.rol === 'REPARTIDOR' ? disponibilidadRepartidor : undefined}
        alCerrarSesion={() => {
          setMensajeSesion('')
          setUsuario(null)
          localStorage.removeItem(CLAVE_SESION)
          navegar('/login', true)
        }}
      />

      {usuario.modoDemostracion && (
        <p
          role="status"
          className="border-b border-amber-500/20 bg-amber-500/10 px-5 py-3 text-center text-sm text-amber-300"
        >
          Modo demostración local: los datos no se guardan en el backend.
        </p>
      )}

      <VistaPorRol
        usuario={usuario}
        alCerrarSesion={alCerrarSesionPorExpiracion}
        headerSection={seccionHeader}
        onHeaderSectionChange={setSeccionHeader}
        onDisponibilidadChange={setDisponibilidadRepartidor}
      />

      <footer
        className={`border-t px-5 py-6 text-center text-xs ${
          CLARO.includes(usuario.rol)
            ? 'border-slate-200 bg-slate-50 text-slate-500'
            : 'border-white/10 text-zinc-500'
        }`}
      >
        © {new Date().getFullYear()} J&D Delivery · Sistema distribuido de gestión de pedidos y entregas
      </footer>

      {/* Campana y chat del pedido (cliente y repartidor) */}
      <AvisoNotificacion />
      <ChatPedido usuario={usuario} />
    </div>
    </NotificacionesProvider>
  )
}

export default App
