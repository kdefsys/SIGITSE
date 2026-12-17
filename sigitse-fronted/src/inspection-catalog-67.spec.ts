import { describe, expect, it } from 'vitest';
import {
  INSPECTION_67_CATALOG,
  getCatalogItemMeta,
  mapCatalogItemsToReviewCategories,
} from './inspection-catalog-67';

describe('inspection-catalog-67', () => {
  it('defines 67 unique items from K01 through K67', () => {
    expect(INSPECTION_67_CATALOG).toHaveLength(67);
    const codes = INSPECTION_67_CATALOG.map((item) => item.code);
    expect(new Set(codes).size).toBe(67);
    expect(codes[0]).toBe('K01');
    expect(codes[66]).toBe('K67');
  });

  it('looks up metadata by code', () => {
    const k01 = getCatalogItemMeta('K01');
    expect(k01?.block).toBe('INCENDIO');
    expect(k01?.group).toBe('Evacuación');
    expect(getCatalogItemMeta('K99')).toBeUndefined();
  });

  it('maps non-conforming items to deduplicated Anexo 6a review categories', () => {
    const categories = mapCatalogItemsToReviewCategories([
      { code: 'K01', status: 'NO_CUMPLE', detail: 'Ancho < 1.20 m', noPhotoReason: null },
      { code: 'K03', status: 'CUMPLE', detail: null, noPhotoReason: null },
      { code: 'K04', status: 'NO_CUMPLE', detail: 'Gabinete dañado', noPhotoReason: null },
      { code: 'K10', status: 'NO_CUMPLE', detail: 'Manguera GLP deteriorada', noPhotoReason: null },
      { code: 'K28', status: 'NO_CUMPLE', detail: 'Fisura en viga', noPhotoReason: null },
      { code: 'K39', status: 'NO_CUMPLE', detail: 'Sin puesta a tierra', noPhotoReason: null },
      { code: 'K45', status: 'NO_CUMPLE', detail: 'Falta baranda', noPhotoReason: null },
      { code: 'K53', status: 'NO_CUMPLE', detail: 'Señalización incompleta', noPhotoReason: null },
    ]);

    expect(categories).toEqual([
      'EVACUACION_SENALIZACION',
      'INSTALACIONES_ELECTRICAS',
      'PROTECCION_INCENDIOS',
      'ESTRUCTURAS_COLAPSO',
      'RIESGO_ELECTROCUCION',
      'CAIDAS_SOPORTES_VIDRIOS',
    ]);
  });
});
