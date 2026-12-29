(() => {
  'use strict';

  // -------------------------------------------------------------------------
  // Configuración y datos de demostración. Todo se guarda en este navegador.
  // -------------------------------------------------------------------------
  const STORAGE = Object.freeze({ users: 'inc_usuarios', incidents: 'inc_incidencias', session: 'inc_sesion_actual' });
  const INACTIVITY_MS = 15 * 60 * 1000;
  const PAGE_SIZE = 10;
  const PRIORITIES = ['urgente', 'alta', 'media', 'baja'];
  const STATUSES = ['en_espera', 'en_proceso', 'terminado'];
  const PRIORITY_LABELS = { urgente: 'Urgente', alta: 'Alta', media: 'Media', baja: 'Baja' };
  const STATUS_LABELS = { en_espera: 'En espera', en_proceso: 'En proceso', terminado: 'Terminado' };
  const ROLES = { admin: 'Administrador', usuario: 'Conductor/Vendedor' };
  const USER_NAMES = ['Carlos Pérez', 'María Gómez', 'Andrés Rodríguez', 'Laura Martínez', 'Jorge López', 'Diana Ramírez', 'Felipe Torres', 'Camila Díaz', 'Santiago Vargas', 'Paula Moreno'];
  const COLOMBIA = 'America/Bogota';
  const dateFormatter = new Intl.DateTimeFormat('es-CO', { timeZone: COLOMBIA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  const shortDateFormatter = new Intl.DateTimeFormat('es-CO', { timeZone: COLOMBIA, day: '2-digit', month: '2-digit', year: 'numeric' });
  const partsFormatter = new Intl.DateTimeFormat('en-US', { timeZone: COLOMBIA, year: 'numeric', month: '2-digit', day: '2-digit' });

  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const toastRegion = document.getElementById('toast-region');
  const ui = { modalStack: [], upload: null, filePromise: null, fileReading: false, ticket: null, detailReturnFocus: null, currentDetailId: null, adminPage: 1, userPage: 1, userQuery: '', filterTimer: null, activitySaveAt: 0, roCounter: 0 };
  let inactivityTimer = null;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const uid = prefix => prefix + '-' + (crypto.getRandomValues(new Uint32Array(2)).toString() || Date.now().toString());
  const normalize = value => String(value ?? '').trim().toLocaleLowerCase('es');
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (_) { return fallback; }
  }
  function saveStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      toast('No se pudo guardar. El almacenamiento del navegador podría estar lleno.', 'error');
      return false;
    }
  }
  function getUsers() { const value = readStore(STORAGE.users, []); return Array.isArray(value) ? value.filter(isObject) : []; }
  function saveUsers(users) { return saveStore(STORAGE.users, users); }
  function getIncidents() { const value = readStore(STORAGE.incidents, []); return Array.isArray(value) ? value.filter(isObject) : []; }
  function saveIncidents(incidents) { return saveStore(STORAGE.incidents, incidents); }
  function getSession() {
    const value = readStore(STORAGE.session, null);
    if (!isObject(value) || !value.userId || !value.sessionId || typeof value.lastActivity !== 'number') return null;
    const user = getUsers().find(item => item.id === value.userId);
    return user?.active ? { ...value, user } : null;
  }
  function saveSession(session) { saveStore(STORAGE.session, session); }

  function todayBogota(date = new Date()) {
    const parts = partsFormatter.formatToParts(date);
    const get = type => parts.find(part => part.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  }
  function formatDate(value, compact = false) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return 'Fecha no disponible';
    return (compact ? shortDateFormatter : dateFormatter).format(date).replace(',', ' ·');
  }
  function compactDay(value) { return todayBogota(new Date(value)).replaceAll('-', ''); }
  function sessionId() {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    return 'SES-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function tempPassword() {
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789#';
    return 'Tmp#' + Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
  }
  function validatePassword(password) {
    return password.length >= 8 && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(password) && /[0-9]/.test(password);
  }
  function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160; }

  function seedUsers() {
    if (localStorage.getItem(STORAGE.users) !== null) return;
    const users = [
      { id: 'ADM-001', name: 'Alejandra Ríos', email: 'admin1@empresa.com', role: 'admin', password: 'Admin#2026', active: true },
      { id: 'ADM-002', name: 'Ricardo Mejía', email: 'admin2@empresa.com', role: 'admin', password: 'Admin#2027', active: true },
      ...USER_NAMES.map((name, index) => ({ id: `USR-${String(index + 1).padStart(3, '0')}`, name, email: `vendedor${String(index + 1).padStart(2, '0')}@empresa.com`, role: 'usuario', password: `Venta#2026-${String(index + 1).padStart(2, '0')}`, active: true }))
    ];
    saveUsers(users);
  }
  function seedIncidents() {
    if (localStorage.getItem(STORAGE.incidents) !== null) return;
    const now = Date.now();
    const samples = [
      { user: 0, invoice: 'FE-48291', plate: 'ABC123', client: 'Comercializadora Andina S.A.S.', novelty: 'El cliente informa una diferencia de dos unidades entre la factura y la mercancía recibida. Se requiere validación de la carga.', priority: 'Alta', status: 'En espera', hours: .3 },
      { user: 1, invoice: 'FE-48285', plate: 'XYZ45D', client: 'Distribuciones El Roble', novelty: 'La entrega llegó después del horario autorizado. El cliente solicita confirmación para recibir la mercancía al día siguiente.', priority: 'Media', status: 'En proceso', hours: 1.5 },
      { user: 3, invoice: 'FE-48270', plate: 'MNP789', client: 'Almacén La Estrella', novelty: 'El cliente no se encontraba en la dirección indicada. La mercancía está pendiente de reentrega.', priority: 'Urgente', status: 'En espera', hours: 3 },
      { user: 6, invoice: 'FE-48266', plate: 'ABC123', client: 'Suministros Horizonte', novelty: 'Factura con firma incompleta del área de recibo. Se solicita revisión del documento de soporte.', priority: 'Baja', status: 'Terminado', hours: 5 },
      { user: 2, invoice: 'FE-48240', plate: 'XYZ45D', client: 'Grupo Comercial Cedro', novelty: 'Recepción aplazada porque el cliente estaba realizando inventario. Se reagendó la entrega.', priority: 'Alta', status: 'En proceso', hours: 24 },
      { user: 4, invoice: 'FE-48231', plate: 'MNP789', client: 'Tienda Central Bogotá', novelty: 'La dirección indicada pertenece a una sucursal cerrada. Se solicitó confirmación de la dirección correcta.', priority: 'Media', status: 'En espera', hours: 27 },
      { user: 5, invoice: 'FE-48214', plate: 'QRS678', client: 'Ferretería San Martín', novelty: 'Empaque con un golpe visible. El cliente recibió la mercancía con reserva y se adjuntó la evidencia.', priority: 'Urgente', status: 'En proceso', hours: 30 },
      { user: 0, invoice: 'FE-48205', plate: 'ABC123', client: 'Comercializadora Andina S.A.S.', novelty: 'Entrega completada; se corrigió el sello del documento de recibo y se confirmó con el cliente.', priority: 'Baja', status: 'Terminado', hours: 34 },
      { user: 7, invoice: 'FE-48168', plate: 'HJK34E', client: 'Servicios Integrales Norte', novelty: 'Cliente sin disponibilidad para recibir el pedido. Se requiere nueva programación en la ruta.', priority: 'Alta', status: 'En espera', hours: 72 },
      { user: 8, invoice: 'FE-48150', plate: 'XYZ45D', client: 'Droguería Salud Integral', novelty: 'Inconsistencia en el código del producto registrado en la factura. El área comercial realiza la verificación.', priority: 'Media', status: 'En proceso', hours: 100 },
      { user: 9, invoice: 'FE-48127', plate: 'MNP789', client: 'Supermercado Los Pinos', novelty: 'Recepción de mercancía completada después de validar el documento y la identificación del conductor.', priority: 'Baja', status: 'Terminado', hours: 120 },
      { user: 1, invoice: 'FE-48098', plate: 'XYZ45D', client: 'Distribuciones El Roble', novelty: 'El cliente no contaba con espacio para almacenar el pedido. Se acordó un despacho parcial.', priority: 'Alta', status: 'En espera', hours: 140 },
      { user: 3, invoice: 'FE-48067', plate: 'ABC123', client: 'Mercantil El Prado', novelty: 'Se requiere evidencia adicional de la entrega para completar el archivo de la factura.', priority: 'Media', status: 'En proceso', hours: 156 },
      { user: 4, invoice: 'FE-48019', plate: 'MNP789', client: 'Almacén La Estrella', novelty: 'Se recibió mercancía y se regularizó la firma del responsable del almacén.', priority: 'Baja', status: 'Terminado', hours: 168 }
    ];
    const incidents = samples.map((sample, index) => {
      const user = getUsers()[sample.user + 2];
      const date = new Date(now - sample.hours * 3600000);
      const status = { 'En espera': 'en_espera', 'En proceso': 'en_proceso', 'Terminado': 'terminado' }[sample.status];
      return { id: uid('INC'), radicado: `RAD-${compactDay(date)}-${String(index + 1).padStart(4, '0')}`, createdAt: date.toISOString(), userId: user.id, userEmail: user.email, sessionId: `SES-DEMO${String(index + 1).padStart(4, '0')}`, invoice: sample.invoice, conductor: user.name, client: sample.client, seller: user.name, plate: sample.plate, priority: sample.priority.toLowerCase(), status, novelty: sample.novelty, photo: 'assets/img/sample-factura.svg', photoName: 'sample-factura.svg' };
    });
    saveIncidents(incidents);
  }
  seedUsers();
  seedIncidents();

  // Iconos locales: sin fuentes ni recursos remotos.
  const paths = {
    box: '<path d="m21 8-9-5-9 5v8l9 5 9-5V8Z"/><path d="m3.3 7.6 8.7 5 8.7-5M12 22v-9M7 5l10 5"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    send: '<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    filter: '<path d="M4 5h16M7 12h10M10 19h4"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.4-4.4"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="m2 2 20 20M6.7 6.7C3.6 8.7 2 12 2 12s3 7 10 7c2.5 0 4.5-.9 6.2-2.2M14.1 5.2A11 11 0 0 1 22 12s-3 7-10 7M10 10a3 3 0 0 0 4 4"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    alert: '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v4M12 17h.01"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m12 12 9-9M15 6l3 3M18 3l3 3"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    zoom: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    route: '<circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M9 19h5a5 5 0 0 0 5-5v-1M6 16V5a3 3 0 0 1 3-3M18 16v3"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 17v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    toggle: '<path d="M16 5h2a4 4 0 0 1 0 8h-2M2 9a4 4 0 0 1 4-4h8a4 4 0 0 1 0 8H6a4 4 0 0 1-4-4Z"/><circle cx="10" cy="9" r="2"/>',
    lock: '<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v4"/>',
    receipt: '<path d="M5 3v18l3-2 2 2 2-2 2 2 2-2 3 2V3l-3 2-2-2-2 2-2-2-2 2-3-2Z"/><path d="M9 9h6M9 13h6"/>'
  };
  const icon = (name, size = 18, className = '') => `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.box}</svg>`;
  const badge = (value, kind = value) => `<span class="badge ${kind.startsWith('p-') || kind.startsWith('e-') || ['rol-admin','rol-usuario','activo','inactivo'].includes(kind) ? esc(kind) : ''}"><span class="d"></span>${esc(value)}</span>`;
  const priorityBadge = value => badge(PRIORITY_LABELS[value] || value, 'p-' + value);
  const statusBadge = value => badge(STATUS_LABELS[value] || value, 'e-' + value);
  const brand = (login = false) => `<${login ? 'div' : 'a'} class="brand"${login ? '' : ' href="#inicio" aria-label="Ir al inicio"'}><img class="brand-logo${login ? ' brand-logo-lg' : ''}" src="assets/img/logo.png" alt="Potencia y Tecnología" width="720" height="249">${login ? '' : '<span class="brand-sub">Incidencias</span>'}</${login ? 'div' : 'a'}>`;
  const button = (label, action = '', kind = '', iconName = '') => `<button type="button" class="btn ${kind}" data-action="${action}">${iconName ? icon(iconName, 17) : ''}${label}</button>`;
  const fieldError = id => `<span class="err" id="${id}-error" aria-live="polite"></span>`;
  const field = (id, label, options = {}) => `<div class="field" id="${id}-field"><label for="${id}">${label}${options.required === false ? '' : '<span class="req" aria-hidden="true">*</span>'}</label>${options.input || `<input class="input" id="${id}" name="${id}" type="${options.type || 'text'}" ${options.attributes || ''} placeholder="${options.placeholder || ''}" value="${esc(options.value || '')}" ${options.required === false ? '' : 'required'}>`}${options.hint ? `<span class="hint">${options.hint}</span>` : ''}${fieldError(id)}</div>`;
  const readOnly = (label, value, mono = false) => { const id = 'readonly-' + (++ui.roCounter); return `<div class="field"><label for="${id}">${label}</label><input class="input ${mono ? 'mono' : ''}" id="${id}" value="${esc(value)}" readonly aria-label="${esc(label)}"></div>`; };
  const modalShell = (content, options = {}) => `<div class="modal ${options.lightbox ? 'lightbox' : ''}"><div class="backdrop"></div>${options.lightbox ? content : `<section class="dialog ${options.large ? 'wide' : ''}" role="dialog" aria-modal="true" aria-live="polite" aria-labelledby="${options.id}-title"><button type="button" class="x" data-action="close-modal" aria-label="Cerrar ventana">×</button><h2 id="${options.id}-title">${esc(options.title || 'Información')}</h2>${options.subtitle ? `<p class="card-sub">${esc(options.subtitle)}</p>` : ''}<div>${content}</div>${options.footer ? `<div class="toolbar" style="justify-content:flex-end;margin-top:1rem">${options.footer}</div>` : ''}</section>`}</div>`;
  const selectOptions = (values, labels, selected) => values.map(value => `<option value="${value}" ${selected === value ? 'selected' : ''}>${esc(labels[value] || value)}</option>`).join('');

  // -------------------------------------------------------------------------
  // Acceso, sesión e inactividad.
  // -------------------------------------------------------------------------
  function login(message = '') {
    closeAllModals();
    clearInterval(inactivityTimer);
    inactivityTimer = null;
    const reason = sessionStorage.getItem('inc_motivo') || '';
    sessionStorage.removeItem('inc_motivo');
    const error = message || reason;
    app.innerHTML = `<main class="auth-wrap"><section class="card auth-card" aria-label="Acceso a la aplicación">${brand(true)}<div class="card-head"><h2>Bienvenido de nuevo</h2><span class="badge-demo">Modo demostración</span></div><p class="muted small" style="margin-bottom:1.25rem">Accede a tu espacio de entregas y ventas.</p><div id="login-error" aria-live="assertive">${error ? `<div class="flash error">${icon('alert', 18)}<span>${esc(error)}</span></div>` : ''}</div><form id="login-form" novalidate>${field('login-email', 'Correo electrónico', { type: 'email', attributes: 'autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="160"' })}${field('login-password', 'Contraseña', { input: `<div class="input-group"><input class="input" id="login-password" name="login-password" type="password" required autocomplete="current-password" placeholder="Tu contraseña"><button type="button" class="btn-eye" data-action="toggle-password" data-target="login-password" aria-label="Mostrar contraseña">${icon('eye', 18)}</button></div>` })}<button type="submit" class="btn btn-primary btn-block">${icon('logout', 18)} Acceder</button></form><div class="demo-accounts"><strong>Acceso de demostración</strong><br>Administrador: <code>admin1@empresa.com</code> / <code>Admin#2026</code><br>Conductor: <code>vendedor01@empresa.com</code> / <code>Venta#2026-01</code><p class="small" style="margin:1rem 0 0">Vista previa estática · Datos guardados únicamente en este navegador.</p></div></section></main>`;
    document.getElementById('login-form').addEventListener('submit', submitLogin);
  }

  function submitLogin(event) {
    event.preventDefault();
    const email = normalize(document.getElementById('login-email').value);
    const password = document.getElementById('login-password').value;
    setError('login-email', email ? '' : 'Ingresa tu correo electrónico.');
    setError('login-password', password ? '' : 'Ingresa tu contraseña.');
    const errorBox = document.getElementById('login-error');
    errorBox.innerHTML = '';
    if (!email || !password) return;
    const user = getUsers().find(item => normalize(item.email) === email && item.password === password);
    if (!user) {
      errorBox.innerHTML = `<div class="flash error">${icon('alert', 18)}<span>Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.</span></div>`;
      return;
    }
    if (!user.active) {
      errorBox.innerHTML = `<div class="flash error">${icon('alert', 18)}<span>Usuario desactivado, contacte al administrador.</span></div>`;
      return;
    }
    const submit = document.querySelector('#login-form button[type="submit"]');
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Ingresando…';
    saveSession({ userId: user.id, sessionId: sessionId(), lastActivity: Date.now() });
    ui.adminPage = 1;
    ui.userPage = 1;
    history.replaceState(null, '', user.role === 'admin' ? '#admin/incidencias' : '#usuario/nuevo');
    startActivityTracking();
    renderApp();
  }

  function logout(expired = false) {
    closeAllModals();
    clearInterval(inactivityTimer);
    inactivityTimer = null;
    ui.activeSession = null;
    try { localStorage.removeItem(STORAGE.session); } catch (_) { /* Sin acceso al almacenamiento. */ }
    if (expired) sessionStorage.setItem('inc_motivo', 'Tu sesión se cerró por inactividad (15 minutos).');
    history.replaceState(null, '', location.pathname + location.search);
    login(expired ? 'Tu sesión se cerró por inactividad (15 minutos).' : '');
  }

  function recordActivity() {
    if (!ui.activeSession) return;
    const session = ui.activeSession;
    session.lastActivity = Date.now();
    const now = Date.now();
    if (now - ui.activitySaveAt > 450) { saveSession(session); ui.activitySaveAt = now; }
  }
  function startActivityTracking() {
    ui.activeSession = readStore(STORAGE.session, null);
    recordActivity();
    clearInterval(inactivityTimer);
    updateCountdown();
    inactivityTimer = setInterval(updateCountdown, 1000);
  }
  function updateCountdown() {
    const session = getSession();
    if (!session) {
      clearInterval(inactivityTimer);
      inactivityTimer = null;
      if (readStore(STORAGE.session, null)) login('Usuario desactivado, contacte al administrador.');
      else login();
      return;
    }
    const remaining = Math.max(0, 15000 * 60 - (Date.now() - session.lastActivity));
    if (remaining <= 0) { logout(true); return; }
    ui.activeSession = session;
    const value = `${String(Math.floor(remaining / 60000)).padStart(2, '0')}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0')}`;
    document.querySelectorAll('[data-countdown]').forEach(element => { element.textContent = value; });
    document.querySelectorAll('[data-session-value]').forEach(element => { element.textContent = session.sessionId; });
    document.querySelectorAll('.idle').forEach(element => { element.classList.toggle('warn', remaining <= 5 * 60000); element.classList.toggle('danger', remaining <= 60000); });
  }

  // -------------------------------------------------------------------------
  // Estructura y navegación de la aplicación.
  // -------------------------------------------------------------------------
  function route() {
    const session = getSession();
    if (!session) return { role: '', view: '' };
    const [role, view] = location.hash.slice(1).split('/');
    if (role !== session.user.role) return { role: session.user.role, view: session.user.role === 'admin' ? 'incidencias' : 'nuevo' };
    const allowed = session.user.role === 'admin' ? ['incidencias', 'usuarios', 'perfil'] : ['nuevo', 'reportes', 'perfil'];
    return { role, view: allowed.includes(view) ? view : allowed[0] };
  }
  function navigate(view) {
    const session = getSession();
    if (!session) return;
    closeAllModals();
    const hash = `#${session.user.role}/${view}`;
    if (location.hash === hash) renderApp();
    else location.hash = hash;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function renderApp() {
    const session = getSession();
    if (!session) { login(); return; }
    const user = getUsers().find(item => item.id === session.userId) || session.user;
    const { role, view } = route();
    const admin = role === 'admin';
    const nav = admin ? [['incidencias', 'Incidencias', 'file'], ['usuarios', 'Usuarios', 'users'], ['perfil', 'Mi perfil', 'user']] : [['nuevo', 'Nuevo reporte', 'receipt'], ['reportes', 'Mis reportes', 'file'], ['perfil', 'Mi perfil', 'user']];
    app.innerHTML = `<div class="app"><aside class="sidebar">${brand()}<span class="badge-demo" style="align-self:flex-start">Modo demostración</span><nav class="nav-desktop" aria-label="Navegación principal">${nav.map(([id, label, iconName]) => `<a href="#${role}/${id}" class="${view === id ? 'active' : ''}" ${view === id ? 'aria-current="page"' : ''}>${icon(iconName, 18)}${label}${admin && id === 'incidencias' ? `<span class="small muted" style="margin-left:auto">${getIncidents().length}</span>` : ''}</a>`).join('')}</nav><div class="user-card">${brand()}<p class="small muted" style="margin:.75rem 0 .25rem">${ROLES[user.role]}</p><p class="small muted mono" style="margin:0;word-break:break-all">${esc(session.sessionId)}</p></div></aside><div class="main"><header class="topbar">${brand()}<div class="spacer"></div><span class="badge-demo mono table-only-desktop">${esc(session.sessionId)}</span><span class="idle" title="Tiempo restante de inactividad"><span class="dot"></span><span>Sesión: <span class="time mono" data-countdown>15:00</span></span></span><button type="button" class="btn btn-ghost btn-sm" data-action="logout" aria-label="Cerrar sesión">${icon('logout', 18)}<span class="table-only-desktop">Salir</span></button></header><main id="contenido"><div id="view-content"></div></main></div><nav class="nav-bottom" aria-label="Navegación móvil">${nav.map(([id, label, iconName]) => `<a href="#${role}/${id}" class="${view === id ? 'active' : ''}" ${view === id ? 'aria-current="page"' : ''}>${icon(iconName, 20)}${label}</a>`).join('')}</nav></div>`;
    const container = document.getElementById('view-content');
    if (view === 'incidencias') renderIncidents(container, user);
    if (view === 'usuarios') renderUsers(container);
    if (view === 'nuevo' || view === 'reportes') renderUserPanel(container, user, session, view);
    if (view === 'perfil') renderProfile(container, user, session);
    startActivityTracking();
    updateCountdown();
  }

  // -------------------------------------------------------------------------
  // Formulario del conductor / vendedor y sus reportes.
  // -------------------------------------------------------------------------
  function renderUserPanel(container, user, session, view) {
    const incidents = getIncidents().filter(item => item.userId === user.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    container.innerHTML = `<div class="card-head"><div><span class="badge-demo">${icon('receipt', 14)} Portal de entregas</span><h1 style="margin:1rem 0 .4rem">Reportar una incidencia</h1><p class="muted small" style="margin:0">Completa la información de la entrega. Los campos marcados con * son obligatorios.</p></div></div><div class="flash info">${icon('route', 20)}<div><strong>Hola, ${esc(user.name.split(' ')[0])}</strong><p class="small" style="margin:.25rem 0 0">${incidents.length} ${incidents.length === 1 ? 'reporte registrado' : 'reportes registrados'} · Tu reporte queda asociado a esta sesión.</p></div></div><form id="incident-form" class="card" novalidate><div class="card-head"><h2>Información de la entrega</h2><span class="card-sub">Registra el soporte y la novedad de la factura.</span></div><div class="form-grid full">${readOnly('Correo de la sesión', user.email)}${readOnly('ID de sesión', session.sessionId, true)}</div><h3 style="margin:1.5rem 0 1rem">${icon('receipt', 17)} Documento de soporte</h3><div class="field" id="invoiceFile-field"><label for="invoiceFile">Foto de la factura <span class="req" aria-hidden="true">*</span></label><div class="dropzone" id="dropzone">${icon('upload', 40, 'ico')}<h3>Adjunta una foto de la factura</h3><p class="hint">JPG, PNG o WEBP · Máximo 5 MB</p><label class="btn btn-sm" for="invoiceFile">Seleccionar archivo</label><input type="file" id="invoiceFile" name="invoiceFile" accept="image/jpeg,image/png,image/webp" required style="position:absolute;width:1px;height:1px;opacity:0"><p class="hint" id="file-name">Ningún archivo seleccionado</p></div><div id="invoice-preview" class="preview" hidden><button type="button" class="remove" data-action="remove-file" aria-label="Quitar archivo">×</button><img id="preview-image" alt="Vista previa de la factura seleccionada"><div class="preview-meta" id="preview-name"></div></div>${fieldError('invoiceFile')}</div><h3 style="margin:1.5rem 0 1rem">${icon('file', 17)} Datos de facturación y entrega</h3><div class="form-grid">${field('invoice', 'Número de factura', { placeholder: 'Ej. FE-48291', attributes: 'maxlength="50"' })}${field('plate', 'Placa del vehículo', { placeholder: 'Ej. ABC123', attributes: 'autocapitalize="characters" spellcheck="false"' })}${field('conductor', 'Nombre del conductor', { value: user.name, attributes: 'maxlength="100"' })}${field('seller', 'Nombre del vendedor', { value: user.name, attributes: 'maxlength="100"' })}${field('client', 'Nombre del cliente o empresa', { placeholder: 'Nombre del cliente o empresa', attributes: 'maxlength="160"' })}</div><h3 style="margin:1.5rem 0 1rem">${icon('filter', 17)} Prioridad y novedad</h3><div class="field" id="priority-field"><label id="priority-label">Prioridad <span class="req" aria-hidden="true">*</span></label><div class="segmented" role="radiogroup" aria-labelledby="priority-label">${PRIORITIES.map(priority => `<label><input type="radio" name="priority" value="${priority}" ${priority === 'media' ? 'checked' : ''}><span class="sw ${priority}"></span>${PRIORITY_LABELS[priority]}</label>`).join('')}</div><span class="err" aria-live="polite"></span></div>${field('novelty', 'Novedad o incidencia', { input: '<textarea class="textarea" id="novelty" name="novelty" required maxlength="1000" placeholder="Describe qué sucedió, las acciones realizadas y lo que se necesita para resolver la novedad."></textarea>', hint: '<span class="counter" id="novelty-count">0 / 1000</span>' })}<div class="toolbar" style="justify-content:flex-end;margin-top:1.25rem"><button type="button" class="btn" data-action="clear-form">${icon('trash', 17)} Limpiar</button><button type="submit" class="btn btn-primary" id="submit-report">${icon('send', 18)} Enviar</button></div></form><section id="report-history" style="margin-top:2rem"><div class="card-head"><h2>Mis reportes</h2><span class="card-sub">${incidents.length} registrados · Solo tus reportes</span></div>${incidents.length ? `<div class="form-grid">${incidents.map(incidentCard).join('')}</div>` : `<div class="card empty">${icon('receipt', 48)}<h3>Aún no tienes reportes</h3><p>Tu primer reporte aparecerá aquí una vez lo envíes.</p></div>`}</section>`;
    bindUserForm(container, user, session);
    if (view === 'reportes') setTimeout(() => document.getElementById('report-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }
  function incidentCard(incident) {
    return `<div class="card inc-card" tabindex="0" role="button" data-incident="${esc(incident.id)}" aria-label="Ver reporte ${esc(incident.radicado)}" style="margin:0"><div class="row1"><span class="radicado">${esc(incident.radicado)}</span>${statusBadge(incident.status)}</div><h3 style="margin:.6rem 0 .25rem;font-size:.95rem">${esc(incident.invoice)} · ${esc(incident.client)}</h3><p class="small muted" style="margin:0">${formatDate(incident.createdAt)} · Placa ${esc(incident.plate)}</p><div style="margin-top:.65rem">${priorityBadge(incident.priority)}</div></div>`;
  }
  function bindUserForm(container, user, session) {
    const form = document.getElementById('incident-form');
    const novelty = document.getElementById('novelty');
    const plate = document.getElementById('plate');
    novelty.addEventListener('input', () => { document.getElementById('novelty-count').textContent = `${novelty.value.length} / 1000`; setError('novelty', ''); });
    plate.addEventListener('input', () => { const position = plate.selectionStart; plate.value = plate.value.toUpperCase().replace(/\s/g, '').slice(0, 6); plate.setSelectionRange(position, position); setError('plate', ''); });
    form.querySelectorAll('input, textarea').forEach(input => input.addEventListener('input', () => { if (input.type !== 'file') setError(input.id, ''); }));
    document.getElementById('invoiceFile').addEventListener('change', handleUpload);
    form.addEventListener('submit', submitReport);
    container.addEventListener('click', event => {
      const row = event.target.closest('[data-incident]');
      if (row) openDetail(row.dataset.incident);
    });
    container.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-incident]')) { event.preventDefault(); openDetail(event.target.dataset.incident); }
    });
  }
  async function handleUpload(event) {
    const file = event.target.files?.[0];
    clearUpload();
    setError('invoiceFile', '');
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) { setError('invoiceFile', 'Selecciona una imagen JPG, PNG o WEBP válida.'); event.target.value = ''; return; }
    if (file.size > 5 * 1024 * 1024) { setError('invoiceFile', 'La imagen supera el máximo permitido de 5 MB.'); event.target.value = ''; return; }
    if (file.size === 0) { setError('invoiceFile', 'El archivo está vacío. Selecciona otra imagen.'); event.target.value = ''; return; }
    ui.fileReading = true;
    ui.filePromise = new Promise(async resolve => {
      let bytes;
      try { bytes = new Uint8Array(await file.arrayBuffer()); }
      catch (_) { setError('invoiceFile', 'No se pudo leer la imagen. Inténtalo nuevamente.'); clearUpload(); event.target.value = ''; resolve(null); return; }
      const signature = file.type === 'image/jpeg' ? bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF : file.type === 'image/png' ? [137,80,78,71,13,10,26,10].every((byte, index) => bytes[index] === byte) : String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP';
      if (!signature) { setError('invoiceFile', 'El contenido no corresponde a una imagen admitida.'); clearUpload(); event.target.value = ''; resolve(null); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const data = String(reader.result || '');
        const expected = file.type === 'image/jpeg' ? /^data:image\/jpeg;base64,/ : file.type === 'image/png' ? /^data:image\/png;base64,/ : /^data:image\/webp;base64,/;
        if (!expected.test(data)) { setError('invoiceFile', 'El contenido no corresponde a una imagen admitida.'); clearUpload(); event.target.value = ''; resolve(null); return; }
        ui.upload = { data, name: file.name };
        document.getElementById('file-name').textContent = file.name;
        document.getElementById('preview-name').textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
        const preview = document.getElementById('preview-image');
        preview.src = data;
        preview.alt = `Vista previa de ${file.name}`;
        document.getElementById('invoice-preview').hidden = false;
        document.getElementById('dropzone').classList.add('hidden');
        resolve(data);
      };
      reader.onerror = () => { setError('invoiceFile', 'No se pudo leer la imagen. Inténtalo nuevamente.'); clearUpload(); resolve(null); };
      reader.readAsDataURL(file);
    }).finally(() => { ui.fileReading = false; });
  }
  function clearUpload() {
    ui.upload = null;
    ui.filePromise = null;
    const preview = document.getElementById('invoice-preview');
    if (preview) preview.hidden = true;
    const image = document.getElementById('preview-image');
    if (image) image.removeAttribute('src');
    const input = document.getElementById('invoiceFile');
    if (input) input.value = '';
    const fileName = document.getElementById('file-name');
    if (fileName) fileName.textContent = 'Ningún archivo seleccionado';
    document.getElementById('dropzone')?.classList.remove('hidden', 'invalid');
  }
  async function submitReport(event) {
    event.preventDefault();
    const session = getSession();
    if (!session) return;
    const submit = document.getElementById('submit-report');
    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Preparando reporte…';
    if (ui.fileReading && ui.filePromise) await ui.filePromise;
    const values = {
      invoice: document.getElementById('invoice').value.trim(),
      conductor: document.getElementById('conductor').value.trim(),
      client: document.getElementById('client').value.trim(),
      seller: document.getElementById('seller').value.trim(),
      plate: document.getElementById('plate').value.toUpperCase().replace(/\s/g, '').trim(),
      priority: document.querySelector('input[name="priority"]:checked')?.value,
      novelty: document.getElementById('novelty').value.trim()
    };
    const errors = {
      invoice: !values.invoice ? 'Ingresa el número de factura.' : values.invoice.length > 50 ? 'Usa máximo 50 caracteres.' : '',
      conductor: !values.conductor ? 'Ingresa el nombre del conductor.' : values.conductor.length > 100 ? 'Usa máximo 100 caracteres.' : '',
      client: !values.client ? 'Ingresa el nombre del cliente o empresa.' : values.client.length > 160 ? 'Usa máximo 160 caracteres.' : '',
      seller: !values.seller ? 'Ingresa el nombre del vendedor.' : values.seller.length > 100 ? 'Usa máximo 100 caracteres.' : '',
      plate: !values.plate ? 'Ingresa la placa del vehículo.' : !/^(?:[A-Z]{3}[0-9]{3}|[A-Z]{3}[0-9]{2}[A-Z])$/.test(values.plate) ? 'Usa el formato ABC123 o ABC12D, sin espacios.' : '',
      novelty: !values.novelty ? 'Describe la novedad o incidencia.' : values.novelty.length > 1000 ? 'La novedad admite máximo 1000 caracteres.' : '',
      invoiceFile: !ui.upload ? 'Adjunta la foto de la factura en JPG, PNG o WEBP.' : ''
    };
    if (!PRIORITIES.includes(values.priority)) errors.priority = 'Selecciona una prioridad.';
    let firstInvalid = null;
    Object.entries(errors).forEach(([key, message]) => { setError(key, message); if (message && !firstInvalid) firstInvalid = document.getElementById(key); });
    document.getElementById('dropzone')?.classList.toggle('invalid', Boolean(errors.invoiceFile));
    if (firstInvalid || errors.priority) {
      submit.disabled = false;
      submit.innerHTML = `${icon('send', 16)} Enviar reporte`;
      (firstInvalid || document.getElementById('priority-field').querySelector('input'))?.focus();
      return;
    }
    const incidents = getIncidents();
    const now = new Date();
    const prefix = `RAD-${compactDay(now)}-`;
    const next = Math.max(0, ...incidents.map(item => item.radicado?.startsWith(prefix) ? Number(item.radicado.slice(-4)) || 0 : 0)) + 1;
    const incident = { id: uid('INC'), radicado: `${prefix}${String(next).padStart(4, '0')}`, createdAt: now.toISOString(), userId: session.userId, userEmail: session.user.email, sessionId: session.sessionId, ...values, status: 'en_espera', photo: ui.upload.data, photoName: ui.upload.name };
    await new Promise(resolve => setTimeout(resolve, 450));
    if (!getSession()) return;
    if (!saveIncidents([incident, ...incidents])) {
      submit.disabled = false;
      submit.innerHTML = `${icon('send', 16)} Enviar reporte`;
      return;
    }
    recordActivity();
    ui.ticket = incident;
    openModal(`<div style="text-align:center"><div class="modal-icon ok">${icon('check', 28)}</div><h2>¡Incidencia radicada!</h2><p class="muted small">Tu reporte fue registrado correctamente.<br>El administrador podrá gestionarlo desde su panel.</p><div class="radicado-big mono">${esc(incident.radicado)}</div><dl class="summary"><div><dt>Fecha y hora</dt><dd>${formatDate(incident.createdAt)}</dd></div><div><dt>Factura</dt><dd>${esc(incident.invoice)}</dd></div><div><dt>Cliente</dt><dd>${esc(incident.client)}</dd></div><div><dt>Conductor</dt><dd>${esc(incident.conductor)}</dd></div><div><dt>Placa</dt><dd>${esc(incident.plate)}</dd></div><div><dt>Sesión</dt><dd class="mono">${esc(incident.sessionId)}</dd></div></dl><div class="toolbar" style="justify-content:center">${priorityBadge(incident.priority)}${statusBadge(incident.status)}</div></div>`, { footer: '<button type="button" class="btn btn-primary" data-action="accept-ticket">Aceptar</button>', onClose: () => { ui.ticket = null; clearReportForm(); renderApp(); } });
  }
  function clearReportForm() {
    const form = document.getElementById('incident-form');
    if (!form) return;
    form.reset();
    form.querySelectorAll('input, textarea').forEach(element => { element.value = ''; element.id && setError(element.id, ''); });
    const defaultPriority = form.querySelector('input[name="priority"][value="media"]');
    if (defaultPriority) defaultPriority.checked = true;
    const conductor = getSession()?.user.name;
    if (conductor) { document.getElementById('conductor').value = conductor; document.getElementById('seller').value = conductor; }
    const counter = document.getElementById('novelty-count');
    if (counter) counter.textContent = '0 / 1000';
    clearUpload();
    setError('priority', '');
    toast('Formulario listo para un nuevo reporte.', 'success');
  }

  // -------------------------------------------------------------------------
  // Panel administrador: filtros, tabla paginada y detalle.
  // -------------------------------------------------------------------------
  const filters = { quick: '7dias', from: '', to: '', plate: '', conductor: '', seller: '', invoice: '', priority: '', status: '' };
  function filteredIncidents() {
    const users = getUsers();
    const today = todayBogota();
    const dateStart = new Date(`${today}T00:00:00-05:00`).getTime();
    let start = null;
    let end = null;
    if (filters.quick === 'hoy') { start = dateStart; end = dateStart + 86400000; }
    if (filters.quick === '7dias') { start = dateStart - 6 * 86400000; end = dateStart + 86400000; }
    if (filters.quick === 'personalizado') {
      start = filters.from ? new Date(`${filters.from}T00:00:00-05:00`).getTime() : null;
      end = filters.to ? new Date(`${filters.to}T00:00:00-05:00`).getTime() + 86400000 : null;
    }
    return getIncidents().filter(item => {
      const time = new Date(item.createdAt).getTime();
      return (start === null || time >= start) && (end === null || time < end) && (!filters.plate || item.plate.toLowerCase().includes(normalize(filters.plate))) && (!filters.conductor || normalize(item.conductor).includes(normalize(filters.conductor))) && (!filters.seller || normalize(item.seller).includes(normalize(filters.seller))) && (!filters.invoice || normalize(item.invoice).includes(normalize(filters.invoice))) && (!filters.priority || item.priority === filters.priority) && (!filters.status || item.status === filters.status) && users.some(user => user.id === item.userId);
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  function renderIncidents(container, user) {
    const all = getIncidents();
    const pending = all.filter(item => item.status === 'en_espera').length;
    const done = all.filter(item => item.status === 'terminado').length;
    container.innerHTML = `<div class="card-head"><div><span class="badge-demo">Administración</span><h1 style="margin:1rem 0 .4rem">Incidencias</h1><p class="muted small" style="margin:0">Consulta, filtra y gestiona las novedades de tu operación.</p></div><div class="spacer"></div>${button('Exportar Excel', 'export-excel', '', 'download')}</div><div class="stats"><div class="stat"><div class="k">Total registrado</div><div class="v">${all.length}</div></div><div class="stat s-warning"><div class="k">En espera</div><div class="v">${pending}</div></div><div class="stat s-info"><div class="k">En proceso</div><div class="v">${all.filter(item => item.status === 'en_proceso').length}</div></div><div class="stat s-success"><div class="k">Terminadas</div><div class="v">${done}</div></div></div><section class="card" aria-label="Listado de incidencias"><div class="card-head"><h2>Incidencias registradas</h2><span class="card-sub">Selecciona una fila para gestionar el reporte.</span></div><div class="filters full" style="grid-column:1/-1"><div class="card-head full" style="margin-bottom:0;grid-column:1/-1"><span class="muted small">${icon('filter', 15)} Filtrar incidencias</span><div class="spacer"></div><button type="button" class="btn btn-ghost btn-sm" data-action="clear-filters">Limpiar filtros</button></div><div class="chips full" aria-label="Fecha rápida" style="grid-column:1/-1">${[['hoy', 'Hoy'], ['7dias', 'Últimos 7 días'], ['personalizado', 'Rango personalizado']].map(([key, label]) => `<button type="button" class="chip ${filters.quick === key ? 'active' : ''}" data-filter-quick="${key}" aria-pressed="${filters.quick === key}">${label}</button>`).join('')}</div>${filters.quick === 'personalizado' ? `<div class="toolbar full" style="grid-column:1/-1"><div class="field" style="flex:1"><label for="filter-from">Desde</label><input class="input" type="date" id="filter-from" value="${esc(filters.from)}"></div><div class="field" style="flex:1"><label for="filter-to">Hasta</label><input class="input" type="date" id="filter-to" value="${esc(filters.to)}" max="${todayBogota()}"></div><span id="filter-date-error" class="err" aria-live="polite" style="flex-basis:100%">${filters.from && filters.to && filters.from > filters.to ? 'La fecha inicial debe ser anterior o igual a la final.' : ''}</span></div>` : ''}<div class="filters full" style="margin:0;grid-column:1/-1">${filterField('filter-plate', 'Placa', filters.plate, 'Buscar placa')}${filterField('filter-conductor', 'Conductor', filters.conductor, 'Buscar conductor')}${filterField('filter-seller', 'Vendedor', filters.seller, 'Buscar vendedor')}${filterField('filter-invoice', 'Número de factura', filters.invoice, 'Buscar factura')}${filterSelect('filter-priority', 'Prioridad', 'Todas las prioridades', PRIORITIES, filters.priority)}${filterSelect('filter-status', 'Estado', 'Todos los estados', STATUSES, filters.status)}</div></div><div class="toolbar" style="justify-content:space-between;margin-bottom:.8rem"><span class="card-sub"><strong id="filtered-count">${filteredIncidents().length}</strong> resultados</span><span class="card-sub">10 por página</span></div><div id="incident-results"></div></section>`;
    renderIncidentResults(container);
    let timer;
    container.querySelectorAll('[id^="filter-"][type="search"]').forEach(input => input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { filters[input.id.replace('filter-', '')] = input.value; ui.adminPage = 1; recordActivity(); refreshIncidentResults(container); }, 150); }));
    container.querySelectorAll('select[id^="filter-"]').forEach(input => input.addEventListener('change', () => { filters[input.id.replace('filter-', '')] = input.value; ui.adminPage = 1; refreshIncidentResults(container); }));
    container.querySelectorAll('[data-filter-quick]').forEach(input => input.addEventListener('click', () => { filters.quick = input.dataset.filterQuick; ui.adminPage = 1; renderIncidents(container, user); }));
    ['filter-from', 'filter-to'].forEach(id => document.getElementById(id)?.addEventListener('change', event => { filters[id.replace('filter-', '')] = event.target.value; ui.adminPage = 1; refreshIncidentResults(container); }));
  }
  function filterField(id, label, value, placeholder) { return `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" type="search" value="${esc(value)}" placeholder="${placeholder}" autocomplete="off"></div>`; }
  function filterSelect(id, label, placeholder, values, value) { return `<div class="field"><label for="${id}">${label}</label><select class="select" id="${id}"><option value="">${placeholder}</option>${selectOptions(values, id.includes('priority') ? PRIORITY_LABELS : STATUS_LABELS, value)}</select></div>`; }
  function renderIncidentResults(container) {
    const results = filteredIncidents();
    const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
    ui.adminPage = Math.min(ui.adminPage, pages);
    const start = (ui.adminPage - 1) * PAGE_SIZE;
    const page = results.slice(start, start + PAGE_SIZE);
    const target = container.querySelector('#incident-results');
    const count = container.querySelector('#filtered-count');
    if (count) count.textContent = results.length;
    const error = document.getElementById('filter-date-error');
    if (error) error.textContent = filters.from && filters.to && filters.from > filters.to ? 'La fecha inicial debe ser anterior o igual a la final.' : '';
    target.innerHTML = results.length ? `${results.length ? `<div class="table-wrap table-only-desktop"><table class="tbl"><caption style="position:absolute;width:1px;height:1px;overflow:hidden">Incidencias filtradas. Selecciona una fila para ver el detalle.</caption><thead><tr><th scope="col">Radicado</th><th scope="col">Fecha/hora</th><th scope="col">Factura</th><th scope="col">Placa</th><th scope="col">Conductor</th><th scope="col">Cliente</th><th scope="col">Vendedor</th><th scope="col">Prioridad</th><th scope="col">Estado</th><th scope="col">Usuario</th></tr></thead><tbody>${page.map(item => { const user = getUsers().find(candidate => candidate.id === item.userId); return `<tr tabindex="0" data-incident="${esc(item.id)}" aria-label="Ver detalle del radicado ${esc(item.radicado)}"><td class="radicado mono small">${esc(item.radicado)}</td><td class="small muted">${formatDate(item.createdAt, true)}</td><td>${esc(item.invoice)}</td><td><strong style="font-weight:500">${esc(item.plate)}</strong></td><td>${esc(item.conductor)}</td><td>${esc(item.client)}</td><td>${esc(item.seller)}</td><td>${priorityBadge(item.priority)}</td><td>${statusBadge(item.status)}</td><td class="small muted" title="${esc(user?.email || item.userEmail)}">${esc(user?.name || item.userEmail)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}<div class="list-mobile">${page.map(item => `<article class="card inc-card" tabindex="0" role="button" data-incident="${esc(item.id)}" aria-label="Ver detalle ${esc(item.radicado)}" style="margin:0"><div class="row1"><span class="radicado mono small">${esc(item.radicado)}</span>${statusBadge(item.status)}</div><h3 style="margin:.65rem 0 .25rem;font-size:1rem">${esc(item.invoice)} · ${esc(item.client)}</h3><p class="small muted" style="margin:0">${formatDate(item.createdAt)}</p><div class="kv"><div>Conductor<b>${esc(item.conductor)}</b></div><div>Placa<b>${esc(item.plate)}</b></div></div><div style="margin-top:.75rem">${priorityBadge(item.priority)}</div></article>`).join('')}</div>${results.length ? `<div class="pager"><span class="card-sub">${start + 1}–${Math.min(start + PAGE_SIZE, results.length)} de ${results.length}</span><div class="toolbar"><button type="button" class="btn btn-sm" data-page="${ui.adminPage - 1}" ${ui.adminPage === 1 ? 'disabled' : ''} aria-label="Página anterior">${icon('left', 16)}</button><span class="card-sub mono">${ui.adminPage} / ${pages}</span><button type="button" class="btn btn-sm" data-page="${ui.adminPage + 1}" ${ui.adminPage === pages ? 'disabled' : ''} aria-label="Página siguiente">${icon('right', 16)}</button></div></div>` : ''}` : `<div class="empty">${icon('search', 52)}<h3>No encontramos incidencias</h3><p>No hay resultados con estos filtros.<br>Prueba con otros datos o limpia los filtros.</p><button type="button" class="btn btn-sm" data-action="clear-filters">Limpiar filtros</button></div>`;
    container.querySelectorAll('[data-page]').forEach(input => input.addEventListener('click', () => { ui.adminPage = Number(input.dataset.page); renderIncidentResults(container); }));
    bindResultRows(target);
  }
  function refreshIncidentResults(container) { renderIncidentResults(container); }
  function bindResultRows(root) {
    root.querySelectorAll('[data-incident]').forEach(row => {
      row.addEventListener('click', () => openDetail(row.dataset.incident));
      row.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(row.dataset.incident); } });
    });
  }
  function openDetail(id) {
    const incident = getIncidents().find(item => item.id === id);
    const session = getSession();
    if (!incident || !session || (session.user.role !== 'admin' && incident.userId !== session.userId)) return;
    const admin = session.user.role === 'admin';
    const owner = getUsers().find(user => user.id === incident.userId);
    const photoName = incident.photoName || 'foto-factura.jpg';
    ui.currentDetailId = incident.id;
    const details = [
      ['Número de factura', incident.invoice], ['Placa del vehículo', incident.plate], ['Nombre del conductor', incident.conductor], ['Nombre del vendedor', incident.seller], ['Cliente o empresa', incident.client, true], ['Usuario', owner?.name || 'Usuario no disponible', true], ['Correo de usuario', owner?.email || incident.userEmail, true], ['ID de sesión', incident.sessionId, true]
    ];
    ui.detailReturnFocus = document.activeElement;
    openModal(`<div class="toolbar" style="margin-bottom:1rem"><span class="radicado mono">${esc(incident.radicado)}</span><span class="small muted">${formatDate(incident.createdAt)}</span><div class="spacer"></div>${priorityBadge(incident.priority)}${statusBadge(incident.status)}</div><div class="detail-grid"><div><dl class="kv-list">${details.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}<div><dt>Novedad o incidencia</dt><dd style="white-space:pre-wrap">${esc(incident.novelty)}</dd></div></dl>${admin ? `<div class="form-grid" style="margin-top:1rem"><div class="field"><label for="detail-status">Estado</label><select class="select" id="detail-status">${selectOptions(STATUSES, STATUS_LABELS, incident.status)}</select></div><div class="field"><label for="detail-priority">Prioridad</label><select class="select" id="detail-priority">${selectOptions(PRIORITIES, PRIORITY_LABELS, incident.priority)}</select></div><p class="hint full" style="margin:0">Los cambios se guardan automáticamente.</p></div>` : ''}</div><div><div class="card-head"><h3 style="margin:0">Foto de la factura</h3><span class="card-sub">Haz clic para ampliar</span></div><button type="button" class="foto-zoom" data-action="enlarge-photo" aria-label="Ampliar foto de la factura ${esc(photoName)}"><img src="${esc(incident.photo)}" alt="Foto de soporte de la factura ${esc(incident.invoice)}" style="width:100%;max-height:430px;object-fit:contain"></button><p class="hint" style="margin-top:.5rem;overflow-wrap:anywhere">${esc(photoName)}</p></div></div>`, { title: 'Detalle de incidencia', large: true, footer: `${button('Cerrar', 'close-modal')}${admin ? button('Guardar y cerrar', 'save-close-detail', 'primary') : ''}` });
    document.getElementById('detail-status')?.addEventListener('change', event => updateIncident(incident.id, { status: event.target.value }));
    document.getElementById('detail-priority')?.addEventListener('change', event => updateIncident(incident.id, { priority: event.target.value }));
  }
  function updateIncident(id, changes) {
    const incidents = getIncidents().map(item => item.id === id ? { ...item, ...changes } : item);
    if (saveIncidents(incidents)) { recordActivity(); toast('Cambios guardados correctamente.', 'success'); }
  }
  function openPhoto(src, name) {
    const modal = openModal(`<button type="button" class="close" data-action="close-modal" aria-label="Cerrar foto">${icon('close', 19)} Cerrar</button><img src="${esc(src)}" alt="Factura ampliada: ${esc(name)}">`, { lightbox: true });
    return modal;
  }

  // -------------------------------------------------------------------------
  // Gestión de usuarios y perfil.
  // -------------------------------------------------------------------------
  function renderUsers(container) {
    container.innerHTML = `<div class="card-head"><div><span class="badge-demo">Administración</span><h1 style="margin:1rem 0 .4rem">Usuarios</h1><p class="muted small" style="margin:0">Administra los accesos y permisos del equipo.</p></div></div><section class="card" aria-label="Usuarios del sistema"><div class="card-head"><div class="field" style="flex:1;max-width:320px"><label for="user-search">Buscar usuario</label><input class="input" id="user-search" type="search" placeholder="Nombre o correo electrónico" autocomplete="off" value="${esc(ui.userQuery)}"></div><div class="spacer"></div>${button('Nuevo usuario', 'new-user', 'btn-primary', 'plus')}</div><div class="toolbar" style="justify-content:space-between;margin-bottom:.75rem"><span class="card-sub">Usuarios del sistema</span><span class="card-sub" id="user-count">${getUsers().length} usuarios</span></div><div id="user-results"></div></section>`;
    renderUserResults(container);
    document.getElementById('user-search').addEventListener('input', event => { ui.userPage = 1; ui.userQuery = event.target.value; renderUserResults(container, ui.userQuery); });
  }
  function renderUserResults(container, query = document.getElementById('user-search')?.value || '') {
    const users = getUsers().filter(user => normalize(user.name + ' ' + user.email).includes(normalize(query)));
    const pages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
    ui.userPage = Math.min(ui.userPage, pages);
    const start = (ui.userPage - 1) * PAGE_SIZE;
    const page = users.slice(start, start + PAGE_SIZE);
    const count = document.getElementById('user-count');
    if (count) count.textContent = `${users.length} usuarios`;
    const target = document.getElementById('user-results');
    const userAvatar = user => `<span class="brand"><span class="logo">${esc(initials(user.name))}</span></span>`;
    const actions = user => `<div class="actions"><button type="button" class="btn btn-ghost btn-sm" data-action="edit-user" data-id="${esc(user.id)}" title="Editar usuario" aria-label="Editar ${esc(user.name)}">${icon('edit', 17)}</button><button type="button" class="btn btn-ghost btn-sm" data-action="reset-password" data-id="${esc(user.id)}" title="Restablecer contraseña" aria-label="Restablecer contraseña de ${esc(user.name)}">${icon('key', 17)}</button><button type="button" class="btn ${user.active ? 'btn-danger' : ''} btn-sm" data-action="toggle-user" data-id="${esc(user.id)}" title="${user.active ? 'Desactivar' : 'Activar'} usuario" aria-label="${user.active ? 'Desactivar' : 'Activar'} ${esc(user.name)}">${icon('toggle', 18)}</button></div>`;
    target.innerHTML = users.length ? `<div class="table-wrap table-only-desktop"><table class="tbl"><thead><tr><th scope="col">Nombre</th><th scope="col">Correo electrónico</th><th scope="col">Rol</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody>${page.map(user => `<tr><td><div class="toolbar">${userAvatar(user)}<strong>${esc(user.name)}</strong></div></td><td class="small muted">${esc(user.email)}</td><td>${badge(ROLES[user.role] || user.role, 'rol-' + user.role)}</td><td>${badge(user.active ? 'Activo' : 'Inactivo', user.active ? 'activo' : 'inactivo')}</td><td>${actions(user)}</td></tr>`).join('')}</tbody></table></div><div class="list-mobile">${page.map(user => `<article class="card"><div class="row1 toolbar" style="justify-content:space-between">${userAvatar(user)}${badge(user.active ? 'Activo' : 'Inactivo', user.active ? 'activo' : 'inactivo')}</div><h3 style="margin:.75rem 0 .25rem">${esc(user.name)}</h3><p class="small muted" style="overflow-wrap:anywhere">${esc(user.email)}</p><p class="small" style="margin:.5rem 0 .75rem">${ROLES[user.role]}</p>${actions(user)}</article>`).join('')}</div>` : `<div class="empty">${icon('users', 52)}<h3>No encontramos usuarios</h3><p>No hay usuarios que coincidan con tu búsqueda.</p></div>`;
    target.insertAdjacentHTML('beforeend', users.length ? `<div class="pager"><span class="card-sub">${start + 1}–${Math.min(start + PAGE_SIZE, users.length)} de ${users.length}</span><div class="toolbar"><button type="button" class="btn btn-sm" data-user-page="${ui.userPage - 1}" ${ui.userPage === 1 ? 'disabled' : ''} aria-label="Página anterior">${icon('left', 16)}</button><span class="card-sub mono">${ui.userPage} / ${pages}</span><button type="button" class="btn btn-sm" data-user-page="${ui.userPage + 1}" ${ui.userPage === pages ? 'disabled' : ''} aria-label="Página siguiente">${icon('right', 16)}</button></div></div>` : '');
    target.querySelectorAll('[data-user-page]').forEach(input => input.addEventListener('click', () => { ui.userPage = Number(input.dataset.userPage); renderUserResults(container, query); }));
  }
  function openUserForm(user = null) {
    const isEdit = Boolean(user);
    openModal(`<form id="user-form" novalidate class="form-grid">${field('user-name', 'Nombre completo', { value: user?.name || '', attributes: 'maxlength="100"' })}${field('user-email', 'Correo electrónico', { type: 'email', value: user?.email || '', attributes: 'maxlength="160" autocomplete="off"' })}${field('user-role', 'Rol', { input: `<select class="select" id="user-role" name="user-role">${selectOptions(['usuario','admin'], ROLES, user?.role || 'usuario')}</select>` })}${!isEdit ? field('user-password', 'Contraseña temporal', { input: '<div class="input-group"><input class="input" type="password" id="user-password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres"><button type="button" class="btn-eye" data-action="toggle-password" data-target="user-password" aria-label="Mostrar contraseña">' + icon('eye', 18) + '</button></div>', hint: 'Debe incluir al menos una letra y un número.' }) : `<div class="flash info full">${icon('key', 18)}<span>La contraseña no se modifica al editar un usuario.</span></div>`}</form>`, { title: isEdit ? 'Editar usuario' : 'Nuevo usuario', footer: `${button('Cancelar', 'close-modal')}<button type="submit" form="user-form" class="btn btn-primary">${isEdit ? 'Guardar cambios' : 'Crear usuario'}</button>` });
    document.getElementById('user-form').addEventListener('submit', event => {
      event.preventDefault();
      const name = document.getElementById('user-name').value.trim();
      const email = document.getElementById('user-email').value.trim().toLowerCase();
      const role = document.getElementById('user-role').value;
      const password = document.getElementById('user-password')?.value || '';
      const errors = {
        'user-name': !name ? 'Ingresa el nombre completo.' : name.length > 100 ? 'Usa máximo 100 caracteres.' : '',
        'user-email': !validEmail(email) ? 'Ingresa un correo electrónico válido.' : getUsers().some(item => item.id !== user?.id && normalize(item.email) === email) ? 'Ya existe un usuario con este correo electrónico.' : '',
        'user-role': !ROLES[role] ? 'Selecciona un rol válido.' : '',
        'user-password': !isEdit && !validatePassword(password) ? 'Ingresa una contraseña temporal de mínimo 8 caracteres, con letra y número.' : ''
      };
      Object.entries(errors).forEach(([id, message]) => setError(id, message));
      const invalid = Object.entries(errors).find(([, message]) => message)?.[0];
      if (invalid) { document.getElementById(invalid).focus(); return; }
      const users = getUsers();
      if (isEdit) {
        saveUsers(users.map(item => item.id === user.id ? { ...item, name, email, role } : item));
        saveIncidents(getIncidents().map(item => item.userId === user.id ? { ...item, userEmail: email } : item));
        toast('Usuario actualizado.', 'success');
      } else {
        const prefix = role === 'admin' ? 'ADM' : 'USR';
        saveUsers([...users, { id: uid(prefix), name, email, role, password, active: true }]);
        toast('Usuario creado correctamente.', 'success');
      }
      closeTopModal(); renderApp();
    });
  }
  function resetUserPassword(id) {
    const user = getUsers().find(item => item.id === id);
    if (!user) return;
    const password = tempPassword();
    saveUsers(getUsers().map(item => item.id === id ? { ...item, password } : item));
    openModal(`<div class="modal-icon ok">${icon('key', 28)}</div><h2>Contraseña temporal</h2><p class="muted">Comparte esta contraseña con ${esc(user.name)}. La contraseña anterior ya no funciona.</p><div class="summary"><div><dt>Contraseña temporal</dt><dd><code id="temporary-password" class="mono">${esc(password)}</code><button type="button" class="btn btn-ghost btn-sm" data-action="copy-password" aria-label="Copiar contraseña temporal">${icon('copy', 17)}</button></dd></div></div><p class="hint">Se recomienda cambiarla desde «Mi perfil».</p>`, { title: 'Restablecer contraseña', footer: button('Entendido', 'close-modal') });
  }
  function toggleUser(id) {
    const user = getUsers().find(item => item.id === id);
    const session = getSession();
    if (!user || !session) return;
    if (user.id === session.userId) { toast('No puedes desactivar tu propio usuario.', 'error'); return; }
    if (!saveUsers(getUsers().map(item => item.id === id ? { ...item, active: !item.active } : item))) return;
    toast(user.active ? 'Usuario desactivado.' : 'Usuario activado.', 'success');
    renderUsers(document.getElementById('view-content'));
  }
  function renderProfile(container, user, session) {
    container.innerHTML = `<div class="card-head"><div><span class="badge-demo">Cuenta</span><h1 style="margin:1rem 0 .4rem">Mi perfil</h1><p class="muted small" style="margin:0">Consulta los datos de tu cuenta y actualiza tu contraseña de acceso.</p></div></div><div class="form-grid"><section class="card"><div class="card-head">${icon('user', 19)}<h2>Información de la cuenta</h2></div><div class="modal-icon ok">${esc(initials(user.name))}</div><h2 style="text-align:center">${esc(user.name)}</h2><p class="small muted" style="text-align:center;margin:.4rem 0 1rem">${ROLES[user.role]}</p><div class="form-grid">${readOnly('Correo electrónico', user.email)}${readOnly('ID de sesión', session.sessionId, true)}${readOnly('Rol', ROLES[user.role])}</div><div class="flash info" style="margin:1rem 0 0">${icon('shield', 19)}<span class="small">Tu sesión se cierra automáticamente tras 15 minutos de inactividad.</span></div></section><section class="card"><div class="card-head">${icon('lock', 19)}<h2>Cambiar contraseña</h2></div><form id="password-form" novalidate class="form-grid full">${field('current-password', 'Contraseña actual', { input: '<div class="input-group"><input class="input" id="current-password" type="password" required autocomplete="current-password" placeholder="Tu contraseña actual"><button type="button" class="btn-eye" data-action="toggle-password" data-target="current-password" aria-label="Mostrar contraseña">' + icon('eye', 18) + '</button></div>' })}${field('new-password', 'Nueva contraseña', { input: '<div class="input-group"><input class="input" id="new-password" type="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres"><button type="button" class="btn-eye" data-action="toggle-password" data-target="new-password" aria-label="Mostrar contraseña">' + icon('eye', 18) + '</button></div>', hint: 'Mínimo 8 caracteres, con al menos una letra y un número.' })}${field('confirm-password', 'Confirmar nueva contraseña', { input: '<div class="input-group"><input class="input" id="confirm-password" type="password" required autocomplete="new-password" placeholder="Repite tu nueva contraseña"><button type="button" class="btn-eye" data-action="toggle-password" data-target="confirm-password" aria-label="Mostrar contraseña">' + icon('eye', 18) + '</button></div>' })}<button type="submit" class="btn btn-primary btn-block full">${icon('shield', 18)} Actualizar contraseña</button></form></section></div>`;
    document.getElementById('password-form').addEventListener('submit', event => {
      event.preventDefault();
      const currentUser = getUsers().find(item => item.id === user.id);
      if (!currentUser) { logout(); return; }
      const current = document.getElementById('current-password').value;
      const next = document.getElementById('new-password').value;
      const confirm = document.getElementById('confirm-password').value;
      const errors = { 'current-password': current !== currentUser.password ? 'La contraseña actual no es correcta.' : '', 'new-password': !validatePassword(next) ? 'La nueva contraseña debe tener mínimo 8 caracteres, con letra y número.' : next === current ? 'La nueva contraseña debe ser diferente a la actual.' : '', 'confirm-password': confirm !== next ? 'Las contraseñas no coinciden.' : '' };
      Object.entries(errors).forEach(([id, message]) => setError(id, message));
      const invalid = Object.entries(errors).find(([, message]) => message)?.[0];
      if (invalid) { document.getElementById(invalid).focus(); return; }
      saveUsers(getUsers().map(item => item.id === user.id ? { ...item, password: next } : item));
      event.target.reset();
      recordActivity();
      toast('Contraseña actualizada correctamente.', 'success');
    });
  }

  // -------------------------------------------------------------------------
  // Exportación real a XLSX: ZIP almacenado + CRC32 + XML Open XML.
  // No se incluyen imágenes: se exporta el nombre del archivo.
  // -------------------------------------------------------------------------
  function downloadExcel() {
    const rows = filteredIncidents();
    if (!rows.length) { toast('No hay resultados para exportar. Ajusta los filtros.', 'error'); return; }
    try {
      const headers = ['Radicado', 'Fecha/hora', 'ID sesión', 'Correo', 'Número factura', 'Conductor', 'Cliente', 'Vendedor', 'Placa', 'Novedad', 'Prioridad', 'Estado', 'Foto'];
      const users = getUsers();
      const data = rows.map(item => [item.radicado, formatDate(item.createdAt), item.sessionId, users.find(user => user.id === item.userId)?.email || item.userEmail, item.invoice, item.conductor, item.client, item.seller, item.plate, item.novelty, PRIORITY_LABELS[item.priority] || item.priority, STATUS_LABELS[item.status] || item.status, item.photoName || '(ver en detalle)']);
      const PHOTO_JPEG = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCADXAKUDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD50ooorqMQooooAKKKnurS5tPL+1280HmLvTzUK7h6jPUU7AQUUUUgCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAK3vC/hbUfEbTPaCKKzt+bi6mbbHEMZ59eOwrBr0Hwfq17onw31u+02bybhNRtwGwCCCpyCD1BrWlGMpe9sJkA1bw74V+Xw/Aus6qv/MQu0/cxn/pnH3+pqC18f6hP5kHiWGHXNPlbc8NwoDIT3jYcrU/2vwz4s41CNPD2sN/y8wrm1lb/AGl/g+o4pT4Js9D/ANJ8YatBDbH5oYLJhLNdL2K9lU+prf394NW/D5/8EWnUa/hGx8QxSXPgi8aeRBvk0y6IWeMf7J6OK4iRGjkZJFKupKsD1BHUV6h4M8Xeb4w0XSdAsIdJ0h7lRIiDdLOMH/WOeT9BXnGr/wDIYv8A/r4k/wDQzWdWMOVSj/wBq5s6F4G8U6/p5vtF0G/vbPJUTRR5ViOoHr+Gay7zRdSstNg1C7sp4bKeV4I5ZFwGkQ4ZfXI717X8P0uNU8K+FrfUYNF1PTLN38u8ttYNhe6SGfLFgWG4j7wwD9aqa5o8Xi/wNBonhXWLPUbjSdcvGke9vEhklhkPyzZcjcD3IrkcnexaV0eYzeCfEsMWoSSaLeKmnxJPdnaP3KOu5WbnoQCais/CPiC9sLG+tNJupbO/n+y2syqNs0vPyLz1+U/lX0bH4u0WLWvFzi+tbnTpZ9K0q4ZZAVljMTQylf7ygt19qZDqOl2MXhnQLK/tXsvD/iSxs0k81QH2wM0kvXoXc89KOZ/1/XoFj5wvvDWtafpX9p3umXMOni4a1Nwy/IJVJDJn1BBH4VJe+E9fsYbyW70m6ijszEs5ZR+7MoBjB5/iBGPrXuNxr2lf8I5ZeHdYuYDo+uarqttcuHDG2czgwT+wDd+4Jq346vLeGLxtFbarp8dwl9ogiuGlDRgoigvxklQRk4BpKbYNHiN78PPF9jaxXN54c1KGCV0jV3iwNzkBQf7uSQOcdasXnww8bWVpNdXfhq/it4ULySMFwqgZJPNeoeNbaO78P+LNS14afpGoTRCSO/0fWvNg1eTcMIbfcTg9egxXE+KbqN/hB8OoluEaaO6vTIgkBZQZFxuHUfjTTbBpIw734ZeNrKzlu7rwzqUdvEm938sNtUdTgEnFUtB8D+KPEFg19omg6he2YJHnRRZUkdQD3/CvoDVtc0L/AIWr4qbQ4kj8XJp3+hXk+obrS6YwqGTYMKGC9MkgkVxWp2d/4x0XwNP4R1mytINJsUtryCXUEtWsp1Yl5WVmBIPXIz0oUn1CyPLtC8I+Idfurm30bRr27ntTtnRIyPKOcYbOMHrweaz9X0u/0bUJbHVrOezvIjh4ZkKsvpxXv9/rEfiXX/Ga6DF4f17RLq7gabTrq9NlPPJHGFNxE+VG0kHufXHr5z8TdHtLv4kWOmaRqcl0bqK2ik+0XoufscjcNF52cMqevahSbaBrQ5mHwX4ln0201CDQ76Wyu1LQTJHlZADgkUV9JWXxW8IeEtY1HTF1y5nsLRIbK3t008vHD5KlGKuHw2485wOneinactY7Culoz5NoooqhBXd+GLK51T4aeILPTomuLsXsE3kR8uUAOWA6muEqexvLmwukubKeW3uEOVkjYqw/GtKclF6gyF1ZGZHUqy8FSMEH3rsviV18Mf8AYEtv/ZqlXxPpPiNFg8Z2e26xtXVbJQso95E6OK3/ABXL4Oh/si6vL99ae00+K2is7U7Fk25+aRv4Qc/d61tGC5JWkraE31Oa+FGm3lz4z0y9gt5Gs7SYSTz4wkagHkseK5fVWV9VvWQhlaeQgjoRuPNbPiHxfqWswCzXy7HS04jsbQbIwPfH3j9a5yspyjyqMRq+7EIUnJAoO1uuDiu10/XdHWzhW6hK3EFvHCrLCCH7tu9weh7g+1Zx13z9Q0WS5lMkdrCqy+YmQHy2WwOpwV59vap5V3Gc38vtRhfQelegS+ItEZ5DEDGpQogNvkrN/wA/Of6dfasVr7T5LzWJFuESO6t9ihrc5MgK88A7clSf+BYocV3A5kbe2PSjCjsBiu1fWtO3XKyXSzxG0MCkW2GkYhsMeABgkYXoBjnIFM0jWtJsNOt7aL5biORy80tuWV9ykFsqwcD7oA7cmjlXcDjQFB4AzQMHJGK6zxBq+jXWnwxWMEwMTHylyUZfvZZ2OQxJKnjHfJrI1q/S+vUZmklhigWJGPDMQvLHP+0SfpxxSaSAysL93A+lBUHqAa7XT9Z0YaBZ2V+gcogDL5bNhxI5BI6bcMM45OMdKsCTw1/Z73XlWijAQAxZYzd3CZz5fQ7cdM1XJfqFzgyA3BGaTj7vH0ru11Xw0YZVEYjBheEKtuVzuLHdkZOM7MDPABHscqHUrI6BDaTXHItmhMHkk7ZTKWEu7HZSOnJ6dKXKu4HM5A4yKK6/+2LXybcQaobSJIUT7ONPWTYwXDHJ67jls9eeelFHKu4HI0UUVABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFSIBjNehlmXyzCuqMXbq35Ezlyq4zB9KMH0rW0LSLjWrx7e2kgiMcLzvJO+xERBliT9K3H+HuvoTH5Ns1yQWitluFMs8YIBkjH8Scjn6+hr6Spw3g6UuWpXs/kYqrJ9DjcH0owfSus/4QnVGuFigm0+5Y3UVkTBdK4WaQsFU46co2f61pRfC7xNIT+4tlQJE+9phtIkRnGMDnAU59DxWcsgwEVeWIt9w/aT7HA4PpRg+ldj/wgOs/Y/thazFkDIGuDKQieWAW3ZGR1445wfSn3Xw/1m3lniMmnyTRs8aolyCZXRA7ogI+ZlUgn6jvR/YGA/6CPyD2k+xxeD6UYPpXYaT4D1nVrawmsfschvFWRIjOBIsZkMYdl7LvBGee3rUVh4M1K+1W60+3ms/OtkRpGeQonzsqKASuclmUdO9P/V7BXa9u9N9u9vzD2suxymD6UYPpXb6h8OPEGn2j3FzHahI4jNIomG5AIzJ6cnap6Z9KB8ONdxY7vsateuqQKZTli23HIGB94dTU/wBg4C1/rH5B7SfY4jB9KCCK6268Da1bNfho4GFlapeSssnWNgSNoIyThWOMA4UmuXraHDGGrRbo1r/cJ1pR3RDRTmGDTa+RxFCWHqyoz3i7G6d1cKKKKwGFFFFAGl/YOsf9AjUv/AWT/Cj+wdY/6BGpf+Asn+FfpFRWXtfI05T83f7B1j/oEal/4Cyf4U9ND1gDB0jUv/AWT/Cv0forty/M6mArKtTXy7oidJSVmfnHpGoahod689mvlzmN4XWWBZFKsMMpVgQcj1Fa0njbxLIkoa+fe5P70QIJEBIJVH27kXKj5VIHHSv0EMaE5KKT9KTyo/7i/lX0E+K6VR808Mm/X/7UyWHa+0fn4vjbxEk7yxzwxu5DHZZRKN4JIkACYD5Zvn+9z1qaDx/4rhSFE1GQxxDaiPAjADbt6FeeK+/fKj/uL+VL5Uf9xfyqHxPh3vhY/ev/AJEf1d/zH57v4u197W6thceXbXUTwSxR26IjIxDEYC4ByByOevqaF8YeIFN2ftRLXLvI7m3QsrOuxmQlcoSoAO3GcV+g/lR/3F/Kjyo/7i/lVf600dvqy+9f/Ih9Xf8AMfn1p3jLxDptrZ29lciGO0wIiLaMsFDlwpYrll3EnaSRmqv/AAkmtLcXs8E7W015EsMzW0Qh3IGDAfKBjkDkda/Q/wAqP+4v5UeVH/cX8qf+tVG7f1ZXfmvX+UX1d/zH58R+MPEKBB9rZ0RVRUkhV12iPytuCCMFOCP4uM5Iqz/wnniXdAzXSO8EvnRO1pGTG2QflO3gcDgcYGK+/vKj/uL+VL5Uf9xfyqXxRQerwq+9f/Ij+rv+Y/PyXxx4mkYH7a8agBSkUCRoyhWXaVVQCuGbg8fMa5+1sby6JFrZ3M5XqIoWfH5Cv0i8qP8AuL+VOVVX7qgfQVceLY0k1Sw6i35/8BC+rX3Z+b7aHrDHP9kal/4CSf4Un9g6x/0CNS/8BZP8K/SKivlq2LnXqSqz3bubqmkrH5u/2DrH/QI1L/wFk/wo/sHWP+gRqX/gLJ/hX6RUVl7XyHyn5u/2DrH/AECNS/8AAWT/AAor9IqKPa+QcoUUUVkUFFFc5c+L9NtvEJ0eZLpZg8cTT+STCryDKIX7E4oA6OiuOHxC0mSG2ltbbUrqO4umskMNsT+9AyAckYBX5gehHNMb4j6EsJlYXqRsFeAvbsouVLhA0ZPBXcQMnHUHoaNQudpRXM6t4z0/S7awnuLfUGW8iedVitmZo40ALs69QAGHrVS3+Ieh3F3PDD9qdYp0tzMIwULs6ouOc4y684xRZgdjRWNrviK00ae2t5obu5ubgM6Q2kDSvsXG5yB/CNy/mMZqndeM9JtdHOpytOLUXT2ZPlHd5iFgeOuPkNAHS0VxEXxM0BoreSU3UC3EU00RkiHzrEgduQSAcMMA8mi6+I+k2ktwtxZarH5E0cDF7cKpd13IAS2OV5+lOwHb0VX0+7S+soLqNXRJkEiq+MgEd8ZqxSAKKKKACiiigAooooAKKKKACiiigArl9T8F6ZqWsT6jcS3okm2M8STlYy6KVR9v95c5Hvg9q6isqfWo4r6eD7NO8VuAbi4Xb5cWRu5ycnjk4BxmgDL03wJoemGH+z7eSBIporhY1kO3zI0ZFYg99rYPrgelQxeANIhR1im1FR5fkw4um/0ePduMcY6BSQMg5zgDoBWk3inSlIBkm39Cv2eTcp7AjHGcd6RPFuiySMkd4rspwdqMR0Yk5x0AVsntijURRuvAmkT6bplisl9b29hDJbxCC4Klo5Mb1Y9SDj29sVVb4caKGuvJlv7dLiVZykMwUI6urKVOMjBReM4rafxPpsbL50rxKxQAyROpyxIGQRx061HZ+KLGeKN5BLEXLAAIzgbU3HJAwOP6U9Q0Ev8AwpaX0VkJ7zUhcWiPGl1HclJmR8blZhjIOF/IYxWfL8P9JlhuLeW41J7Sadrn7O1ySiSMWJK8Z53Hv3q/J4v0pRbtHK8kcrEF1jbEfDnnjrlGGOtTP4q0mOKWWSeREhwJS0LjyySRhuOD8pyO2KVmFzEb4Z6DJpb2Fybye3MLQLvmAKKxQ5UqBg5jXnr19avar4I0rU0nE5uUM08NyzRyYIeJNiEZBGNvatK98QWNlfi1uGcHyGuGkAyqqATg98kKxAx0U1UvPFunwBAhlkYvtceWy+Xwx+YkcfcPHWnqwNrTrRbGygtUkkkSJAgaQgsQPXGKsVif8JPpO1Ha4ZVd1jUtEwyW6HkdD61OdahGt/2YYpBLjO8lQDxngE7mHuARmkBqUVl2utW11dahbxLKXsvv/Lnf1zt7nBBX6in6Hq0WsWzTQRtGqttIZlJ6Z52k4PPQ8igZo0UUUAFFFFABRRRQAUUUUAFZl3oljd3Uk88bs0ihZFErKkgHTcoOGxnqRWnXMahDqC6zdTx295P8im1aK5EcSYX5lZSeST3KngjpigDQi8O6bFnELMxIJZ5WZmIzgkk5PWiDw5pkEflx258vJIQyMVGVKnAzgZDNn61yLWviyWWO4xILiIFVdigyvzfwhsFsNgZ74rX1W01ybTdL8iaZr1DiVhiMA7hhnAfsAR/EOTx6MRoy+FdKlKmWKV3Vdu9p3LEdcE5yf/1Uf8IrpWX2wyqrxtGyiZwGUgAgjPsPyFZkWn6tNpupQb7y2aW6iaFjPmSNMrvwdx9GPXn0HSmab/wkqXyteRSeV5zMyI6MjLl89TuBPyFQMYyc0agav/CJ6QetvIRksQZnwSd3JGeT87c9s0+XwtpMsLRPA5V23uTK+5iQwJJzk5Dtn1zVfX4L24vgtqt+Ins5Y2eGRVCuSpXALD5uG59+tUbq11tvDfkKsn2jLCLy3Kyry21nPmAHjbkA8E55AxQM2brw3pV0zvcWiSStgGUk78BdoAbOQMcY9z60248M6VPM0ssDF3Ys2JXAY4IyQDgn5m+mag0IXcN9dPdwXqCZwirJJ5qDG4l87jjPTAAAG3vmsC2tPEtvNcspuyjs27DqWHzuV2B3ZT1TJwvAxj0BHSzeF9JmMZe3YFFCLtlcfKDkDg+uD+FWrjR7W4uxczCYyqdy4mcKrbdu4LnAOCRmuPS98Sz3txbo87SRKfOEKxBVb5toQt2+5ndzjOKuaXF4iTWrI3ySvbo8gmdmjZSGLnK8ggDEYHtmiwHQQeH9Nt5PMt7YRSkMrPGxVpAxydxBy3PPOamsNJtrGR5LfzfMf77SSs5fgAZJJzgDj0rB0u31SG8djFdp/rxI0swdXLSfuyqljgKuSeBxxg1c8Mx3VtAqXVrfpMyqsr3FyJQzgHcy/McAn0x1HAxSA6GiiigYUUUUAFFFFABRRRQAVhXviWzs725tZkmEsARuFGHDf3TnnHGfqK3ay7/Q9Ov5N93B5j+YJc7iDuC7QeD6HFAEFlr4uZblTY3McUEKzmVihDKwJGAGJyQD2qtY+L7K9kVIYLhjvVJCCjCMscICQxzk+mcd8Vs2+n21v5hhj2l41jb5jyqghR+AJqjD4b0yKRHSKQSKd28zOSx7FiT8xHbPTtRoISXxDbQ6ANWkinWJhkRYBkJyRtwDjPB79qpz+MrCBpUlhuFdJjCEIUM2N2XwTwuEJyavHw3pj2AspoDPbAEBJpGk25zkgk5B+Y8+9JN4b0yZmaSGQs3GfOfKrzlV54U7myBwc0aALq2uR6ZIomtpniMTS+ZGykBVGSSCc45Az05FVLLxfp1zdQwndCJQSJJWQLkAnHXkYU/MOPetKfSbOdWWWMuDGYuXbhS27A545Ax6YHpTLfQrCC4jnWJ2kQNt3yM4yxJZsE43HJyevNPQB+natFfXt7arFJHLalQ4cqchs4PBOOmcHBwR61o1SstMtbKeaa3RxJLgMWdm4BJAGTwMsTgetXaQwooooAKKKKACiiigAooooAKKKKACiiigAoopCyg4JGaAFopu9f7w/Ojev94fnQA6im71/vD86N6/3h+dADqKbvX+8Pzo3r/eH50AOopu9f7w/Ojev94fnQA6im71/vD86N6/3h+dADqKbvX+8Pzo3r/eH50AOopu9f7w/Ojev94fnQA6im71/vD86N6/3h+dADqKbvX+8PzooAdRRRQAVUn/ANaat1Un/wBYaqImMornddutaivJl0yFpI1iBQeUCpOGz83qCFwO+artfa95iiO3mMZRcloBuTn5j2BOM4H6d6pK5NzqqK5Oe88RrLIYLdni4CF4VDHhM5UHg8t3xxT/ALR4ijhHnR7pDCXQRQh8vj7rnjbj2/WnYLnU0VyL3fiRGZ4rYuckvG0YAGN2FQ55yAvPr+nU2pka2haYYlKKXGMYbHP60rAiWiiikMKKKKACiiigAooooAKKKKACiiigC9RRRUFBVSf/AFpq3TGjRjkjmmnYTKlFWvJT0/WjyU9P1p8wrFWirXlJ6frR5Ken60cwWKtFWvKT0/WjyU9P1o5gsVaKteUnp+tHkp6frRzBYq0Va8pPT9aPKT0/WjmCxVoq15Ken60eUnp+tHMFirRVryk9P1o8lPT9aOYLFWirXkp6frR5Ken60cwWKtFWvJT0oo5gsSUUUVJQUUUUAclrmtCx8SR2t1fzWyNEj20MUSuJzuIcMSDjHyjqvXvXO/8ACeXjW7Sqtt5nzBDsfbyEZdwz15YcZ/LmiirikyW7M0fEniq6t/7MNo0StPDHcpCVOZshyy7uigYXr1z7VYuPEt/F4asr9DYNJPcGIy4k8sLhiOMbskgD9aKKLL8RJsp6h4s1Ozt553+x7FJwPKY7fmmGSd3OPKB6DOT0qCbx3cpLGqfZWjKMTKYmGRl8SBc9Nq529e1FFPlQX2F/4Tq6+yAoLSSZ2Zlby3VTEOPMxk/XHWtzw74gudQ1UWly9szG3EoFurY6L1LY67umPxooocVqCZb1bWv7O1WxjuG8oXFtKywkZ3SgptGQOPvEZ6Vyp8a6iVWWOWzaJlADGF1XOY9xIyT8pcr79aKKUUtBydjZ1nXLmK402G3uljv5rX7QYAmYn+U8ZK55bgcjHJPpWPp3ijUJHtQLlruVseTGqqou8FvMySBt2jAGcc+tFFCQrnX+ELy6vtFEt+xa5E0qOSqr92RgMAEjAAA/Ctuiipe5SCiiikMKKKKAP//Z'), c => c.charCodeAt(0));
      const PHOTO_W = 165, PHOTO_H = 215;
      const photoRows = data.map((row, index) => (rows[index].photoName ? index + 2 : null)).filter(Boolean);
      const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:N${data.length + 1}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="2" width="25" customWidth="1"/><col min="3" max="4" width="27" customWidth="1"/><col min="5" max="5" width="18" customWidth="1"/><col min="6" max="9" width="28" customWidth="1"/><col min="10" max="10" width="65" customWidth="1"/><col min="11" max="13" width="22" customWidth="1"/><col min="14" max="14" width="26" customWidth="1"/></cols><sheetData>${[headers, ...data].map((row, index) => `<row r="${index + 1}"${photoRows.includes(index + 1) ? ' ht="172" customHeight="1"' : ''}>${row.map((value, column) => `<c r="${columnName(column)}${index + 1}" t="inlineStr" s="${index === 0 ? 1 : column === 9 ? 2 : 0}"><is><t xml:space="preserve">${xmlEscape(spreadsheetSafe(value))}</t></is></c>`).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:N${data.length + 1}"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>${photoRows.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
      const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
      const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
      const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="22000" windowHeight="12000"/></bookViews><sheets><sheet name="Incidencias" sheetId="1" r:id="rId1"/></sheets></workbook>';
      const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
      const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><color rgb="FF111827"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0008CF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>';
      const files = [['[Content_Types].xml', contentTypes], ['_rels/.rels', rels], ['xl/workbook.xml', workbook], ['xl/_rels/workbook.xml.rels', workbookRels], ['xl/worksheets/sheet1.xml', xml], ['xl/styles.xml', styles]];
      if (photoRows.length) {
        const off = 38100, cx = PHOTO_W * 9525, cy = PHOTO_H * 9525;
        const drawings = photoRows.map((excelRow, i) => `<xdr:oneCellAnchor><xdr:from><xdr:col>13</xdr:col><xdr:colOff>${off}</xdr:colOff><xdr:row>${excelRow - 1}</xdr:row><xdr:rowOff>${off}</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Foto ${i + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`).join('');
        files.push(['xl/worksheets/_rels/sheet1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>']);
        files.push(['xl/drawings/drawing1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${drawings}</xdr:wsDr>`]);
        files.push(['xl/drawings/_rels/drawing1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${photoRows.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/foto${i + 1}.jpeg"/>`).join('')}</Relationships>`]);
        photoRows.forEach((_, i) => files.push([`xl/media/foto${i + 1}.jpeg`, PHOTO_JPEG]));
      }
      const blob = new Blob([createZip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `incidencias_${todayBogota()}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast(`Exportación lista: ${rows.length} incidencias filtradas.`, 'success');
    } catch (_) { toast('No se pudo generar el archivo Excel. Inténtalo nuevamente.', 'error'); }
  }
  const columnName = index => String.fromCharCode(65 + index);
  const xmlEscape = value => String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));
  const spreadsheetSafe = value => /^[=+@-]/.test(String(value)) ? "'" + String(value) : String(value);
  const encoder = new TextEncoder();
  let crcTable;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); crcTable[n] = c >>> 0; }
    }
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xFF];
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function createZip(files) {
    const chunks = [];
    const directory = [];
    const parts = [];
    let offset = 0;
    const date = new Date();
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    for (const [name, content] of files) {
      const fileName = encoder.encode(name);
      const data = typeof content === 'string' ? encoder.encode(content) : content;
      const crc = crc32(data);
      const local = new Uint8Array(30 + fileName.length);
      const view = new DataView(local.buffer);
      view.setUint32(0, 0x04034B50, true); view.setUint16(4, 20, true); view.setUint16(6, 0, true); view.setUint16(8, 0, true); view.setUint16(10, dosTime, true); view.setUint16(12, dosDate, true); view.setUint32(14, crc, true); view.setUint32(18, data.length, true); view.setUint32(22, data.length, true); view.setUint16(26, fileName.length, true); view.setUint16(28, 0, true); local.set(fileName, 30);
      parts.push(local, data);
      const central = new Uint8Array(46 + fileName.length);
      const centralView = new DataView(central.buffer);
      centralView.setUint32(0, 0x02014B50, true); centralView.setUint16(4, 20, true); centralView.setUint16(6, 20, true); centralView.setUint16(8, 0, true); centralView.setUint16(10, 0, true); centralView.setUint16(12, dosTime, true); centralView.setUint16(14, dosDate, true); centralView.setUint32(16, crc, true); centralView.setUint32(20, data.length, true); centralView.setUint32(24, data.length, true); centralView.setUint16(28, fileName.length, true); centralView.setUint16(30, 0, true); centralView.setUint16(32, 0, true); centralView.setUint16(34, 0, true); centralView.setUint16(36, 0, true); centralView.setUint32(38, 0, true); centralView.setUint32(42, offset, true); central.set(fileName, 46);
      directory.push(central);
      offset += local.length + data.length;
    }
    const directorySize = directory.reduce((total, item) => total + item.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054B50, true); endView.setUint16(4, 0, true); endView.setUint16(6, 0, true); endView.setUint16(8, files.length, true); endView.setUint16(10, files.length, true); endView.setUint32(12, directorySize, true); endView.setUint32(16, offset, true); endView.setUint16(20, 0, true);
    return new Blob([...parts, ...directory, end]);
  }

  // -------------------------------------------------------------------------
  // Modales: foco inicial, recorrido con Tab y cierre con Escape.
  // -------------------------------------------------------------------------
  function openModal(content, options = {}) {
    const previous = document.activeElement;
    const id = uid('modal');
    const backdrop = document.createElement('div');
    backdrop.innerHTML = modalShell(content, { ...options, id });
    modalRoot.appendChild(backdrop);
    ui.modalStack.push({ id, backdrop, previous, onClose: options.onClose });
    document.body.style.overflow = 'hidden';
    const focusTarget = backdrop.querySelector('input:not([type="hidden"]), select, textarea, .btn-primary, .close, button');
    setTimeout(() => focusTarget?.focus(), 20);
    backdrop.addEventListener('click', event => { if (event.target.classList.contains('backdrop') || event.target.classList.contains('lightbox')) closeTopModal(); });
    recordActivity();
    return id;
  }
  function closeTopModal() {
    const entry = ui.modalStack.pop();
    if (!entry) return;
    entry.backdrop.remove();
    if (!ui.modalStack.length) document.body.style.overflow = '';
    entry.onClose?.();
    if (entry.previous?.isConnected && getSession()) { try { entry.previous.focus(); } catch (_) { /* Foco anterior no disponible. */ } }
  }
  function closeAllModals() { while (ui.modalStack.length) closeTopModal(); }

  // -------------------------------------------------------------------------
  // Eventos globales y utilidades compartidas.
  // -------------------------------------------------------------------------
  function setError(id, message) {
    const input = document.getElementById(id);
    const field = document.getElementById(id + '-field');
    if (!field) return;
    const error = document.getElementById(id + '-error') || field.querySelector('.err');
    if (error) error.textContent = message;
    if (input) { input.classList.toggle('invalid', Boolean(message)); input.setAttribute('aria-invalid', Boolean(message).toString()); if (message) input.setAttribute('aria-describedby', id + '-error'); else input.removeAttribute('aria-describedby'); }
  }
  function toast(message, kind = 'success') {
    const item = document.createElement('div');
    item.className = 'flash ' + (kind === 'error' ? 'error' : 'ok');
    item.setAttribute('role', 'status');
    item.innerHTML = `${icon(kind === 'error' ? 'alert' : 'check', 19)}<span>${esc(message)}</span>`;
    const topbar = document.querySelector('.topbar');
    const target = topbar?.parentElement || document.querySelector('.auth-card') || app;
    if (topbar) topbar.insertAdjacentElement('afterend', item);
    else target.prepend(item);
    setTimeout(() => item.remove(), 4000);
  }
  document.addEventListener('click', event => {
    const viewButton = event.target.closest('[data-view]');
    if (viewButton) { navigate(viewButton.dataset.view); return; }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'toggle-password') {
      const input = document.getElementById(target.dataset.target);
      if (input) { const visible = input.type === 'password'; input.type = visible ? 'text' : 'password'; target.innerHTML = icon(visible ? 'eyeoff' : 'eye', 17); target.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña'); }
    }
    if (action === 'logout') logout();
    if (action === 'clear-form') clearReportForm();
    if (action === 'remove-file') clearUpload();
    if (action === 'accept-ticket') closeTopModal();
    if (action === 'export-excel') downloadExcel();
    if (action === 'clear-filters') { Object.assign(filters, { quick: '7dias', from: '', to: '', plate: '', conductor: '', seller: '', invoice: '', priority: '', status: '' }); ui.adminPage = 1; renderApp(); }
    if (action === 'new-user') openUserForm();
    if (action === 'edit-user') openUserForm(getUsers().find(user => user.id === target.dataset.id));
    if (action === 'reset-password') resetUserPassword(target.dataset.id);
    if (action === 'toggle-user') toggleUser(target.dataset.id);
    if (action === 'close-modal') closeTopModal();
    if (action === 'save-close-detail') closeTopModal();
    if (action === 'enlarge-photo') { const incident = getIncidents().find(item => item.id === ui.currentDetailId) || { photo: '', invoice: '', photoName: '' }; openPhoto(incident.photo, incident.photoName || incident.invoice); }
    if (action === 'copy-password') {
      const value = document.getElementById('temporary-password')?.textContent || '';
      const fallback = () => { const input = document.createElement('textarea'); input.value = value; input.style.position = 'fixed'; input.style.opacity = '0'; document.body.appendChild(input); input.select(); document.execCommand('copy'); input.remove(); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).catch(fallback);
      else fallback();
      toast('Contraseña temporal copiada.');
    }
  });
  document.addEventListener('submit', event => { if (event.target.id === 'user-form') { event.preventDefault(); } });
  document.addEventListener('keydown', event => {
    const top = ui.modalStack[ui.modalStack.length - 1];
    if (!top) return;
    if (event.key === 'Escape') { event.preventDefault(); closeTopModal(); return; }
    if (event.key !== 'Tab') return;
    const controls = Array.from(top.backdrop.querySelectorAll('button:not(:disabled), input:not(:disabled):not([type="hidden"]), select, textarea, a[href], [tabindex="0"]')).filter(element => element.getClientRects().length);
    if (!controls.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  ['pointerdown', 'pointermove', 'keydown', 'input', 'scroll'].forEach(name => window.addEventListener(name, recordActivity, { passive: true, capture: true }));
  window.addEventListener('hashchange', () => { closeAllModals(); if (getSession()) renderApp(); });
  window.addEventListener('storage', event => {
    if (event.key === STORAGE.users) { const session = getSession(); if (!session && readStore(STORAGE.session, null)) logout(false); else if (session) renderApp(); }
    if (event.key === STORAGE.session && !getSession() && !ui.modalStack.length && !document.getElementById('login-form')) login();
  });
  if (getSession()) { startActivityTracking(); renderApp(); }
  else {
    const session = readStore(STORAGE.session, null);
    if (session) login('Usuario desactivado, contacte al administrador.');
    else login();
  }
})();
