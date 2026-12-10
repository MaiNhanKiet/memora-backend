import {
  GemstoneLayoutRuleError,
  gemstoneLayoutRevision,
  isNodeOnlyChange,
  parseGemstoneLayout,
  planGemstoneLayout,
  type StoredGemstoneGroup,
} from './gemstone-layout';

describe('gemstone layout rules (CAT-LAYOUT)', () => {
  it('fills slot code, node name, slot index and sequence by default (D3)', () => {
    expect(
      parseGemstoneLayout([
        { code: 'MAIN', isRequired: true, slots: [{}, { slotIndex: 5 }] },
        { code: 'SIDE', slots: [{ code: 'LEFT', glbNodeName: 'Gem.Left' }] },
      ]),
    ).toEqual([
      {
        code: 'MAIN',
        isRequired: true,
        sequenceNo: 1,
        slots: [
          {
            code: 'GEM_SLOT_MAIN_1',
            slotIndex: 1,
            glbNodeName: 'GEM_SLOT_MAIN_1',
          },
          {
            code: 'GEM_SLOT_MAIN_5',
            slotIndex: 5,
            glbNodeName: 'GEM_SLOT_MAIN_5',
          },
        ],
      },
      {
        code: 'SIDE',
        isRequired: false,
        sequenceNo: 2,
        slots: [{ code: 'LEFT', slotIndex: 1, glbNodeName: 'Gem.Left' }],
      },
    ]);
  });

  it.each([
    [
      'a lowercase group code',
      [{ code: 'main', slots: [{}] }],
      'groups[0].code',
    ],
    [
      'a duplicate group code',
      [
        { code: 'MAIN', slots: [{}] },
        { code: 'MAIN', slots: [{}] },
      ],
      'groups[1].code',
    ],
    ['a group without slots', [{ code: 'MAIN', slots: [] }], 'groups[0].slots'],
    [
      'a duplicate slot index',
      [{ code: 'MAIN', slots: [{ slotIndex: 1 }, { slotIndex: 1 }] }],
      'groups[0].slots[1].slotIndex',
    ],
    [
      'a node name used twice in the template',
      [
        { code: 'MAIN', slots: [{ glbNodeName: 'GEM_A' }] },
        { code: 'SIDE', slots: [{ glbNodeName: 'GEM_A' }] },
      ],
      'groups[1].slots[0].glbNodeName',
    ],
    [
      'a node name with spaces',
      [{ code: 'MAIN', slots: [{ glbNodeName: 'Gem slot' }] }],
      'groups[0].slots[0].glbNodeName',
    ],
  ])('rejects %s', (_label, input, field) => {
    expect(() => parseGemstoneLayout(input)).toThrow(
      new GemstoneLayoutRuleError(field),
    );
  });

  it('rejects more than 50 slots in total', () => {
    const many = Array.from({ length: 51 }, () => ({}));
    expect(() => parseGemstoneLayout([{ code: 'MAIN', slots: many }])).toThrow(
      'GEMSTONE_LAYOUT_INVALID:slots',
    );
  });

  it('gives a stable revision that ignores input order and has a value for no layout', () => {
    const a = parseGemstoneLayout([
      {
        code: 'MAIN',
        sequenceNo: 1,
        slots: [{ slotIndex: 1 }, { slotIndex: 2 }],
      },
      { code: 'SIDE', sequenceNo: 2, slots: [{}] },
    ]);
    const b = parseGemstoneLayout([
      { code: 'SIDE', sequenceNo: 2, slots: [{}] },
      {
        code: 'MAIN',
        sequenceNo: 1,
        slots: [{ slotIndex: 2 }, { slotIndex: 1 }],
      },
    ]);
    expect(gemstoneLayoutRevision(a)).toBe(gemstoneLayoutRevision(b));
    expect(gemstoneLayoutRevision([])).toMatch(/^[0-9a-f]{16}$/);
    expect(gemstoneLayoutRevision(a)).not.toBe(gemstoneLayoutRevision([]));
  });

  it('D2: an ACTIVE template may only change node names', () => {
    const stored = parseGemstoneLayout([{ code: 'MAIN', slots: [{}] }]);
    const renamedNode = parseGemstoneLayout([
      { code: 'MAIN', slots: [{ glbNodeName: 'GEM_MAIN_NEW' }] },
    ]);
    const extraSlot = parseGemstoneLayout([{ code: 'MAIN', slots: [{}, {}] }]);
    const nowRequired = parseGemstoneLayout([
      { code: 'MAIN', isRequired: true, slots: [{}] },
    ]);
    expect(isNodeOnlyChange(stored, renamedNode)).toBe(true);
    expect(isNodeOnlyChange(stored, extraSlot)).toBe(false);
    expect(isNodeOnlyChange(stored, nowRequired)).toBe(false);
    expect(isNodeOnlyChange(stored, [])).toBe(false);
  });

  it('plans groups by code and slots by index (D4 drops a removed group)', () => {
    const stored: StoredGemstoneGroup[] = [
      {
        id: 'g-main',
        code: 'MAIN',
        isRequired: true,
        sequenceNo: 1,
        slots: [
          { id: 's1', code: 'GEM_SLOT_MAIN_1', slotIndex: 1, glbNodeName: 'A' },
          { id: 's2', code: 'GEM_SLOT_MAIN_2', slotIndex: 2, glbNodeName: 'B' },
        ],
      },
      {
        id: 'g-old',
        code: 'OLD',
        isRequired: false,
        sequenceNo: 2,
        slots: [{ id: 's9', code: 'X', slotIndex: 1, glbNodeName: 'X' }],
      },
    ];
    const plan = planGemstoneLayout(
      stored,
      parseGemstoneLayout([
        { code: 'MAIN', slots: [{ slotIndex: 1 }, { slotIndex: 3 }] },
        { code: 'NEW', slots: [{}] },
      ]),
    );
    expect(plan.deleteGroupIds).toEqual(['g-old']);
    expect(plan.updateGroups.map(({ id }) => id)).toEqual(['g-main']);
    expect(plan.createGroups.map(({ code }) => code)).toEqual(['NEW']);
    expect(plan.updateSlots.map(({ id }) => id)).toEqual(['s1']);
    expect(plan.createSlots).toEqual([
      {
        groupId: 'g-main',
        value: {
          code: 'GEM_SLOT_MAIN_3',
          slotIndex: 3,
          glbNodeName: 'GEM_SLOT_MAIN_3',
        },
      },
    ]);
    expect(plan.deleteSlotIds).toEqual(['s2']);
  });
});
