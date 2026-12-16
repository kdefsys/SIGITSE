import type { ItseRequest } from './types';

export const riskCriterionOptions = [
  { function: 'SALUD', label: 'Salud', criteria: [
    ['1.1', 'Primer nivel sin camas de internamiento: categoría I-1 o I-2.'],
    ['1.2', 'Primer nivel sin camas de internamiento: categoría I-3.'],
    ['1.3', 'Primer nivel: categoría I-4, con camas de internamiento o usuarios no autosuficientes.'],
    ['1.4', 'Segundo nivel: usuarios no autosuficientes o camas de internamiento; categoría II.'],
    ['1.5', 'Tercer nivel: usuarios no autosuficientes o camas de internamiento; categoría III.'],
  ] },
  { function: 'ENCUENTRO', label: 'Encuentro', criteria: [
    ['2.1', 'Edificación con carga de ocupantes hasta 50 personas.'],
    ['2.2', 'Edificación con carga de ocupantes mayor a 50 personas.'],
    ['2.3', 'La actividad de encuentro se realiza en el sótano.'],
    ['2.4', 'Discotecas, casinos, tragamonedas, teatros, cines, salas de concierto, anfiteatros, auditorios, centros de convenciones, clubes, estadios, plazas de toros, coliseos, hipódromos, velódromos, autódromos, polideportivos, parques de diversión, zoológicos o templos.'],
  ] },
  { function: 'HOSPEDAJE', label: 'Hospedaje', criteria: [
    ['3.1', 'Hasta 3 estrellas y hasta 4 pisos, ecolodge o albergue, sin sótano.'],
    ['3.2', 'Hasta 3 estrellas y hasta 4 pisos, ecolodge o albergue, con sótano.'],
    ['3.3', 'Más de 4 pisos o ubicado por encima del cuarto piso.'],
    ['3.4', 'Sótano de estacionamiento mayor a 500 m² o depósitos/servicios generales mayores a 250 m².'],
  ] },
  { function: 'EDUCACION', label: 'Educación', criteria: [
    ['4.1', 'Educación inicial, primaria, secundaria o para personas con discapacidad: hasta 3 pisos.'],
    ['4.2', 'Edificación educativa de más de 3 pisos.'],
    ['4.3', 'Centro de educación superior: universidad, instituto, centro o escuela superior.'],
    ['4.4', 'Edificación remodelada o acondicionada para uso educativo.'],
  ] },
  { function: 'INDUSTRIAL', label: 'Industrial', criteria: [
    ['5.1', 'Taller artesanal de transformación manual o con herramientas manuales; puede incluir comercialización.'],
    ['5.2', 'Industria en general.'],
    ['5.3', 'Fábrica o taller de explosivos, pirotécnicos o materiales relacionados.'],
  ] },
  { function: 'OFICINAS_ADMINISTRATIVAS', label: 'Oficinas administrativas', criteria: [
    ['6.1', 'Edificación hasta 4 pisos y/o planta techada por piso de hasta 560 m².'],
    ['6.2', 'Conformidad de obra de hasta 5 años con giro de diseño, o remodelación/ampliación/cambio de giro con conformidades correspondientes.'],
    ['6.3', 'Áreas e instalaciones comunes con Certificado ITSE vigente.'],
    ['6.4', 'Áreas e instalaciones comunes sin Certificado ITSE vigente.'],
    ['6.5', 'Cualquier número de pisos con planta techada por piso mayor a 560 m².'],
  ] },
  { function: 'COMERCIO', label: 'Comercio', criteria: [
    ['7.1', 'Edificación hasta 3 pisos y/o área techada total hasta 750 m².'],
    ['7.2', 'Módulo, stand o puesto en mercado, galería o centro comercial con licencia corporativa.'],
    ['7.3', 'Edificación de más de 3 pisos y/o área techada total mayor a 750 m².'],
    ['7.4', 'Áreas e instalaciones comunes de edificaciones mixtas, mercados, galerías o centros comerciales.'],
    ['7.5', 'Mercado minorista/mayorista, supermercado, tienda por departamentos, complejo, centro o galería comercial.'],
    ['7.6', 'Comercialización de explosivos, pirotécnicos o materiales relacionados.'],
  ] },
  { function: 'ALMACEN', label: 'Almacén', criteria: [
    ['8.1', 'Almacén o estacionamiento no techado; puede incluir áreas administrativas y servicios techados.'],
    ['8.2', 'Almacén o estacionamiento techado.'],
    ['8.3', 'Almacén de explosivos, pirotécnicos o materiales relacionados.'],
  ] },
] as const satisfies ReadonlyArray<{
  function: ItseRequest['establishmentFunctions'][number];
  label: string;
  criteria: ReadonlyArray<readonly [string, string]>;
}>;

export type RiskCriterionAnswer = 'APLICA' | 'NO_CORRESPONDE';
export interface EstablishmentRiskDeclaration {
  version: 'ANITSE_20250528_200';
  criteria: Record<string, RiskCriterionAnswer>;
  additionalFactors: { glpOrFuel: boolean | null; boiler: boolean | null };
  declarationAccepted: boolean;
}

