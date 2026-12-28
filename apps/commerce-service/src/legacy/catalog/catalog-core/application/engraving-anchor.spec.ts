import type {
  GemstoneSlotRecord,
  RingTemplateRecord,
} from './catalog.repository';
import { toAnchorNodes, toTemplateResponse } from './catalog.mapper';
import { engravingAnchorOf } from './engraving-spec';

// Shapes of the engraving specs recorded from the live GLBs (10/12/2026): every template names
// ENGRAVE_SURFACE; a band described by boundary_uv unrolls, a signet top is a plane.
const signetSpec = {
  engrave_surface: {
    node: 'ENGRAVE_SURFACE',
    uv: { mapping: 'planar' },
    plane_z_mm: 4.2,
    boundary: [],
    forbidden_zones: [],
  },
};
const bypassSpec = {
  engrave_surface: {
    node: 'ENGRAVE_SURFACE',
    uv: {},
    boundary_uv: [],
    forbidden_zones: [],
  },
};

const slot = {
  glbNodeName: 'GEM_SLOT_MAIN_LEFT',
  slotIndex: 1,
} as unknown as GemstoneSlotRecord;

describe('engraving anchor read from the GLB engraving spec', () => {
  it('uses the recorded node and surface type, never a fixed name', () => {
    expect(engravingAnchorOf(signetSpec)).toEqual({
      nodeName: 'ENGRAVE_SURFACE',
      surfaceType: 'PLANE',
    });
    expect(engravingAnchorOf(bypassSpec)).toEqual({
      nodeName: 'ENGRAVE_SURFACE',
      surfaceType: 'UNROLLED_ARC',
    });
  });

  it('honours an explicit surface_type and a custom node name', () => {
    expect(
      engravingAnchorOf({
        engrave_surface: { node: 'BAND_TOP', surface_type: 'cylinder' },
      }),
    ).toEqual({ nodeName: 'BAND_TOP', surfaceType: 'CYLINDER' });
  });

  it('has no engraving anchor without an engraving surface', () => {
    expect(engravingAnchorOf(null)).toBeUndefined();
    expect(engravingAnchorOf({})).toBeUndefined();
    expect(engravingAnchorOf({ engrave_surface: 'x' })).toBeUndefined();
  });

  it('builds the 3D anchors from the slots plus the recorded engraving surface', () => {
    const anchors = toAnchorNodes([slot], engravingAnchorOf(signetSpec));
    expect(anchors).toEqual([
      {
        nodeName: 'GEM_SLOT_MAIN_LEFT',
        slotNumber: 1,
        slotType: 'CENTER_STONE',
      },
      { nodeName: 'ENGRAVE_SURFACE', surfaceType: 'PLANE' },
    ]);
    expect(JSON.stringify(anchors)).not.toContain('Engrave_Inner_Plane');
    expect(toAnchorNodes([slot], undefined)).toHaveLength(1);
  });

  it('reports the engraving surface type on the template response', () => {
    const template = {
      id: 't1',
      code: 'SIGNET_001_FP',
      name: 'Signet',
      glbAssetKey: 'templates/t1/models/a.glb',
      stoneLayout: 'NONE',
      designSupportedPersonalizationPackages: ['FINGERPRINT'],
      galleryImages: [],
      status: 'ACTIVE',
      createdAt: new Date('2026-12-10T00:00:00Z'),
      updatedAt: new Date('2026-12-10T00:00:00Z'),
    } satisfies RingTemplateRecord;
    expect(
      toTemplateResponse({ ...template, engraveSpecJson: signetSpec })
        .engraveSurfaceType,
    ).toBe('PLANE');
    expect(toTemplateResponse(template).engraveSurfaceType).toBe('NONE');
  });
});
