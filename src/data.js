// Datos inventados para la demo. "Distribuidora Tuerca Sur" no existe.
// Precios en pesos, SIN IVA, para la lista base (A). Las demás listas aplican un factor.

export const EMPRESA = {
  nombre: 'Distribuidora Tuerca Sur',
  iva: 0.21,
  horario_atencion: 'lunes a viernes de 8 a 17',
  corte_despacho: 'Los pedidos aprobados antes de las 12 salen al día hábil siguiente.',
};

export const LISTAS = {
  A: { nombre: 'Lista A (general)', factor: 1 },
  B: { nombre: 'Lista B (volumen)', factor: 0.92 },
  C: { nombre: 'Lista C (interior)', factor: 1.05 },
};

export const TRANSPORTES = {
  'TR-01': { nombre: 'Expreso Norte', nota: 'Entrega en 48 horas en AMBA' },
  'TR-02': { nombre: 'Cargas del Sur', nota: 'Entrega en 3 a 5 días hábiles' },
  'TR-03': { nombre: 'La Costa', nota: 'Sale martes y jueves' },
};

export const CLIENTES = [
  {
    id: 'C-1001',
    razon_social: 'Ferretería Don Mario',
    contacto: 'Mario',
    cuit: '20123456789',
    pin: '1234',
    localidad: 'Quilmes, Buenos Aires',
    lista: 'A',
    cupo: 5_000_000,
    deuda: 3_100_000,
    facturas_vencidas: 0,
    entrega: { transportes: ['TR-01'], retiro: true, reparto_propio: true, default: { tipo: 'reparto_propio' } },
    vendedor: 'Laura Giménez',
  },
  {
    id: 'C-1002',
    razon_social: 'Corralón Los Andes',
    contacto: 'Graciela',
    cuit: '30712345674',
    pin: '5678',
    localidad: 'Godoy Cruz, Mendoza',
    lista: 'B',
    cupo: 12_000_000,
    deuda: 2_000_000,
    facturas_vencidas: 0,
    entrega: { transportes: ['TR-02'], retiro: false, reparto_propio: false, default: { tipo: 'transporte', codigo: 'TR-02' } },
    vendedor: 'Martín Sosa',
  },
  {
    id: 'C-1003',
    razon_social: 'Bulonera El Faro',
    contacto: 'Ricardo',
    cuit: '27234567893',
    pin: '4321',
    localidad: 'Mar del Plata, Buenos Aires',
    lista: 'C',
    cupo: 2_000_000,
    deuda: 1_850_000,
    facturas_vencidas: 1,
    entrega: { transportes: ['TR-03', 'TR-02'], retiro: true, reparto_propio: false, default: { tipo: 'transporte', codigo: 'TR-03' } },
    vendedor: 'Laura Giménez',
  },
];

// stock: unidades de venta disponibles. alternativa: SKU sugerido si no hay stock.
export const PRODUCTOS = [
  // Tornillería y fijaciones
  { sku: 'TOR-AUT-8x1', nombre: 'Tornillo autoperforante 8 x 1 pulgada', marca: 'Fixer', categoria: 'tornillería', unidad: 'caja x 100', precio: 6_800, stock: 420 },
  { sku: 'TOR-AUT-10x1', nombre: 'Tornillo autoperforante 10 x 1 pulgada', marca: 'Fixer', categoria: 'tornillería', unidad: 'caja x 100', precio: 7_900, stock: 310 },
  { sku: 'TOR-DRY-6x1', nombre: 'Tornillo para durlock 6 x 1 pulgada', marca: 'Fixer', categoria: 'tornillería', unidad: 'caja x 1000', precio: 18_500, stock: 95 },
  { sku: 'TOR-MAD-4x40', nombre: 'Tornillo para madera 4 x 40 milímetros', marca: 'Fixer', categoria: 'tornillería', unidad: 'caja x 200', precio: 9_200, stock: 0, alternativa: 'TOR-MAD-4x40-B' },
  { sku: 'TOR-MAD-4x40-B', nombre: 'Tornillo para madera 4 x 40 milímetros', marca: 'Tornimax', categoria: 'tornillería', unidad: 'caja x 200', precio: 8_700, stock: 150 },
  { sku: 'TAR-NYL-6', nombre: 'Tarugo de nylon 6 milímetros', marca: 'Fischer', categoria: 'tornillería', unidad: 'bolsa x 100', precio: 3_400, stock: 800 },
  { sku: 'TAR-NYL-8', nombre: 'Tarugo de nylon 8 milímetros', marca: 'Fischer', categoria: 'tornillería', unidad: 'bolsa x 100', precio: 4_600, stock: 640 },
  { sku: 'TAR-NYL-10', nombre: 'Tarugo de nylon 10 milímetros', marca: 'Fischer', categoria: 'tornillería', unidad: 'bolsa x 50', precio: 4_100, stock: 12 },
  { sku: 'BUL-HEX-38', nombre: 'Bulón hexagonal 3/8 x 2 pulgadas con tuerca', marca: 'Tornimax', categoria: 'tornillería', unidad: 'caja x 50', precio: 14_300, stock: 70 },
  { sku: 'CLA-2', nombre: 'Clavo punta paris 2 pulgadas', marca: 'Acindar', categoria: 'tornillería', unidad: 'kilo', precio: 3_900, stock: 500 },
  { sku: 'CLA-3', nombre: 'Clavo punta paris 3 pulgadas', marca: 'Acindar', categoria: 'tornillería', unidad: 'kilo', precio: 3_900, stock: 430 },

  // Mechas y discos
  { sku: 'MEC-HSS-6', nombre: 'Mecha acero rápido 6 milímetros', marca: 'Ezeta', categoria: 'mechas', unidad: 'unidad', precio: 2_300, stock: 260 },
  { sku: 'MEC-HSS-8', nombre: 'Mecha acero rápido 8 milímetros', marca: 'Ezeta', categoria: 'mechas', unidad: 'unidad', precio: 3_600, stock: 0, alternativa: 'MEC-HSS-8-B' },
  { sku: 'MEC-HSS-8-B', nombre: 'Mecha acero rápido 8 milímetros', marca: 'Bosch', categoria: 'mechas', unidad: 'unidad', precio: 4_900, stock: 85 },
  { sku: 'MEC-HSS-10', nombre: 'Mecha acero rápido 10 milímetros', marca: 'Ezeta', categoria: 'mechas', unidad: 'unidad', precio: 5_200, stock: 140 },
  { sku: 'MEC-WID-6', nombre: 'Mecha widia para hormigón 6 milímetros', marca: 'Ezeta', categoria: 'mechas', unidad: 'unidad', precio: 2_100, stock: 300 },
  { sku: 'MEC-WID-8', nombre: 'Mecha widia para hormigón 8 milímetros', marca: 'Ezeta', categoria: 'mechas', unidad: 'unidad', precio: 2_800, stock: 220 },
  { sku: 'MEC-WID-10', nombre: 'Mecha widia para hormigón 10 milímetros', marca: 'Ezeta', categoria: 'mechas', unidad: 'unidad', precio: 3_700, stock: 160 },
  { sku: 'DIS-COR-115', nombre: 'Disco de corte para metal 115 milímetros', marca: 'Tyrolit', categoria: 'discos', unidad: 'caja x 25', precio: 21_500, stock: 60 },
  { sku: 'DIS-DIA-115', nombre: 'Disco diamantado continuo 115 milímetros', marca: 'Tyrolit', categoria: 'discos', unidad: 'unidad', precio: 9_800, stock: 45 },
  { sku: 'DIS-FLA-115', nombre: 'Disco flap grano 60 de 115 milímetros', marca: 'Norton', categoria: 'discos', unidad: 'caja x 10', precio: 23_000, stock: 30 },

  // Herramientas manuales
  { sku: 'MAR-CAR-500', nombre: 'Martillo carpintero 500 gramos', marca: 'Bahco', categoria: 'herramientas manuales', unidad: 'unidad', precio: 17_900, stock: 40 },
  { sku: 'DES-JUE-6', nombre: 'Juego de destornilladores 6 piezas', marca: 'Stanley', categoria: 'herramientas manuales', unidad: 'unidad', precio: 21_400, stock: 55 },
  { sku: 'PIN-UNI-8', nombre: 'Pinza universal 8 pulgadas', marca: 'Bahco', categoria: 'herramientas manuales', unidad: 'unidad', precio: 15_600, stock: 48 },
  { sku: 'LLA-AJU-10', nombre: 'Llave ajustable 10 pulgadas', marca: 'Bahco', categoria: 'herramientas manuales', unidad: 'unidad', precio: 19_800, stock: 0, alternativa: 'LLA-AJU-10-B' },
  { sku: 'LLA-AJU-10-B', nombre: 'Llave ajustable 10 pulgadas', marca: 'Stanley', categoria: 'herramientas manuales', unidad: 'unidad', precio: 18_200, stock: 26 },
  { sku: 'CIN-MET-5', nombre: 'Cinta métrica 5 metros', marca: 'Stanley', categoria: 'herramientas manuales', unidad: 'unidad', precio: 8_900, stock: 120 },
  { sku: 'NIV-ALU-60', nombre: 'Nivel de aluminio 60 centímetros', marca: 'Stanley', categoria: 'herramientas manuales', unidad: 'unidad', precio: 16_300, stock: 34 },

  // Herramientas eléctricas
  { sku: 'TAL-PER-650', nombre: 'Taladro percutor 650 watts', marca: 'Bosch', categoria: 'herramientas eléctricas', unidad: 'unidad', precio: 98_000, stock: 14 },
  { sku: 'AMO-115-850', nombre: 'Amoladora angular 115 milímetros 850 watts', marca: 'Bosch', categoria: 'herramientas eléctricas', unidad: 'unidad', precio: 112_000, stock: 9 },
  { sku: 'ATO-12V', nombre: 'Atornillador inalámbrico 12 volts', marca: 'Black+Decker', categoria: 'herramientas eléctricas', unidad: 'unidad', precio: 76_500, stock: 3 },

  // Electricidad
  { sku: 'CAB-UNI-2.5', nombre: 'Cable unipolar 2,5 milímetros', marca: 'Prysmian', categoria: 'electricidad', unidad: 'rollo x 100 metros', precio: 58_000, stock: 40 },
  { sku: 'CAB-UNI-1.5', nombre: 'Cable unipolar 1,5 milímetros', marca: 'Prysmian', categoria: 'electricidad', unidad: 'rollo x 100 metros', precio: 39_500, stock: 55 },
  { sku: 'CIN-AIS-20', nombre: 'Cinta aisladora 20 metros', marca: '3M', categoria: 'electricidad', unidad: 'caja x 10', precio: 12_600, stock: 200 },
  { sku: 'TOM-DOB-10', nombre: 'Toma doble 10 amperes', marca: 'Cambre', categoria: 'electricidad', unidad: 'caja x 10', precio: 27_800, stock: 25 },

  // Pinturería, adhesivos y plomería
  { sku: 'SIL-TRA-280', nombre: 'Silicona transparente cartucho 280 mililitros', marca: 'Fischer', categoria: 'adhesivos', unidad: 'caja x 12', precio: 30_100, stock: 38 },
  { sku: 'ADH-CON-1L', nombre: 'Adhesivo de contacto 1 litro', marca: 'Pegamil', categoria: 'adhesivos', unidad: 'unidad', precio: 11_400, stock: 66 },
  { sku: 'TEF-3/4', nombre: 'Cinta de teflón 3/4 pulgada', marca: 'Tacsa', categoria: 'plomería', unidad: 'caja x 50', precio: 9_700, stock: 150 },
  { sku: 'LIJ-AGU-120', nombre: 'Lija al agua grano 120', marca: 'Norton', categoria: 'pinturería', unidad: 'paquete x 50', precio: 19_900, stock: 44 },
  { sku: 'PIN-ROD-22', nombre: 'Rodillo antigota 22 centímetros', marca: 'El Galgo', categoria: 'pinturería', unidad: 'unidad', precio: 7_600, stock: 90 },
  { sku: 'GUA-MOT-T9', nombre: 'Guante moteado talle 9', marca: 'Pampero', categoria: 'seguridad', unidad: 'docena', precio: 14_200, stock: 75 },
];

// Estados: pendiente_validacion · aprobado · en_preparacion · despachado · entregado · rechazado
// Las fechas son relativas a "hoy" (días hacia atrás) para que la demo siempre se vea actual.
export const PEDIDOS_SEMILLA = [
  {
    numero: 'P-20481', cliente_id: 'C-1001', hace_dias: 32, estado: 'entregado',
    entrega: { tipo: 'reparto_propio' },
    items: [
      { sku: 'TOR-AUT-8x1', cantidad: 20 }, { sku: 'TAR-NYL-8', cantidad: 15 },
      { sku: 'MEC-WID-8', cantidad: 30 }, { sku: 'SIL-TRA-280', cantidad: 4 }, { sku: 'CIN-AIS-20', cantidad: 6 },
    ],
  },
  {
    numero: 'P-20733', cliente_id: 'C-1001', hace_dias: 6, estado: 'despachado',
    entrega: { tipo: 'transporte', codigo: 'TR-01' }, guia: 'EN-558213', despachado_hace_dias: 1,
    items: [
      { sku: 'TOR-AUT-8x1', cantidad: 20 }, { sku: 'TAR-NYL-8', cantidad: 15 },
      { sku: 'MEC-HSS-8', cantidad: 20 }, { sku: 'DIS-COR-115', cantidad: 3 }, { sku: 'CIN-AIS-20', cantidad: 6 },
    ],
  },
  {
    numero: 'P-20702', cliente_id: 'C-1002', hace_dias: 9, estado: 'entregado',
    entrega: { tipo: 'transporte', codigo: 'TR-02' },
    items: [
      { sku: 'CAB-UNI-2.5', cantidad: 10 }, { sku: 'CAB-UNI-1.5', cantidad: 10 },
      { sku: 'TOM-DOB-10', cantidad: 8 }, { sku: 'CLA-2', cantidad: 50 },
    ],
  },
  {
    numero: 'P-20760', cliente_id: 'C-1002', hace_dias: 2, estado: 'en_preparacion',
    entrega: { tipo: 'transporte', codigo: 'TR-02' },
    items: [{ sku: 'TAL-PER-650', cantidad: 4 }, { sku: 'AMO-115-850', cantidad: 3 }, { sku: 'DIS-COR-115', cantidad: 10 }],
  },
  {
    numero: 'P-20644', cliente_id: 'C-1003', hace_dias: 15, estado: 'entregado',
    entrega: { tipo: 'transporte', codigo: 'TR-03' },
    items: [{ sku: 'BUL-HEX-38', cantidad: 8 }, { sku: 'TOR-MAD-4x40', cantidad: 10 }, { sku: 'TEF-3/4', cantidad: 4 }],
  },
  {
    numero: 'P-20771', cliente_id: 'C-1003', hace_dias: 1, estado: 'rechazado',
    motivo_estado: 'Excede el cupo de crédito y hay una factura vencida. Administración espera el pago para liberarlo.',
    entrega: { tipo: 'transporte', codigo: 'TR-03' },
    items: [{ sku: 'BUL-HEX-38', cantidad: 10 }, { sku: 'DIS-FLA-115', cantidad: 6 }],
  },
];
