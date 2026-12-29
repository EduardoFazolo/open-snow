// Streets of this mountain that were read by eye (tools/resort/measured.mjs, docs/VILLAGE.md): `strip.py` rolls a street out straight from the national aerial photo (20 cm a point) with a ruler beside it; what is
// painted and paved is read off there and held against the reference walk. s: metres along the street from its beginning, o: metres to the right of its line in the road map, below 0 to the left.
export default [
  {
    walk: true, bare: 1,
    name: 'Rue des Vikings', // from Sport 2000 past the Hôtel Les Mélèzes and the roundabout to the avenue: the street of the reference walk
    line: [[-5945.7,171],[-5934,163.3],[-5926.2,157.1],[-5914.5,140.9],[-5909.5,127.8],[-5908.9,125.9],[-5906.2,108.1],[-5903.9,82.2],[-5904.5,68.2],[-5904.7,66.2],[-5909.7,51],[-5910.4,49.2],[-5913.8,41.9],[-5914.8,40.2],[-5919.5,33.7],[-5925.8,26],[-5927.2,24.5],[-5934.8,18],[-5952,7.9],[-5975.6,-3],[-5997.8,-12.3],[-5999.5,-13.3],[-6004.4,-16.7],[-6011.3,-23.9],[-6013.1,-24.6],[-6014.9,-25.5],[-6016.5,-26.7],[-6017.7,-28.3],[-6018.7,-30.1],[-6019.7,-33.9],[-6018.7,-37.7],[-6016.7,-41.1],[-6029.4,-56.5],[-6042.9,-73.9],[-6057.4,-90.5],[-6072.5,-106.4],[-6074,-107.8],[-6078.6,-111.6]], // prettier-ignore
    // The driven lanes: from where to where, between which edges. In `open` two one-way arms run over one large area.
    lanes: [[0, 60, -3.9, 2.6], [60, 226, -3.1, 3.1], [286, 312, -4.2, 4.2], [312, 384, -4.9, 1.9]],
    middle: [[0, 0], [10, -0.65], [52, -0.65], [66, 0], [306, 0], [322, -1.5], [370, -1.5], [382, 0]],
    open: [222, 266],
    ring: { x: -6011, z: -34, was: 10, island: 5, outer: 12 },
    // Asphalt beside the lanes, out to there (a fourth number: and at its end out to there).
    yards: [[0, 63, -9.6], [62, 77, -8], [76, 227, -8.7], [226, 247, -8.5], [246, 264, -8.5, -6.4], [262, 290, -6.4, -4.4], [317, 373, -7.4], [0, 84, 5.9], [83, 227, 8.3], [226, 263, 8.6, 13.6], [311, 369, 4.3]],
    // Parking bays: from, to, their inner and outer end, how wide one is along the street, how far it leans along it for each metre outwards. The last number: they stand along the street.
    bays: [[3.6, 19.5, -4, -9.4, 2.55, -0.5], [31, 62.5, -4, -9.4, 2.55, -0.5], [76.1, 180, -3.2, -8.6, 3.25, -0.4], [180, 226, -3.4, -8.6, 2.5, 0], [84, 115, 3.3, 8.2, 2.6, 0.45], [148, 180, 3.3, 8.2, 2.6, 0.45], [199, 224, 3.3, 8.2, 2.6, 0.45], [24, 62, 3.4, 5.8, 5.5, 0, 1], [319, 372, -5.1, -7.4, 5.5, 0, 1], [313, 367, 2.1, 4.3, 5.5, 0, 1]],
    crosses: [[63, 76, -3.4, -7.9], [181.5, 197.5, 3.4, 8.2]], // boxes with a cross: keep clear
    zigzag: [[132, 146, 3.6, 6.6, 2]], // the bus stop
    // Other white lines, and broad stripes of a hatched area: s, o, s, o, how broad.
    lines: [[235, 1.8, 238.6, 4.6, 0.4], [239, 2.2, 246.6, 7.4, 0.4], [243, 3.2, 251, 8.6, 0.4], [247.5, 5.2, 253, 9, 0.4], [254.2, 3.6, 260, 3.2, 0.12], [260, 3.2, 260, 8.4, 0.12], [260, 8.4, 254.2, 3.6, 0.12], [256, 4, 260, 6.4, 0.4], [257.6, 4, 260, 5, 0.4]],
    zebra: [[125.5, -3.1, 125.5, 8.6], [229, -5, 229, 9], [231.5, -5.4, 249.5, -7], [298, -6, 298, 7.2]],
    // Where one walks: 'tar' an old asphalt path, 'stone' setts. s, o of its middle.
    paths: [
      ['tar', [[82, 10.35], [226, 10.35], [231, 11.4]]], ['tar', [[125.5, 8.4], [125.5, 10.4]]], ['tar', [[229, 8.8], [229, 11]]],
      ['stone', [[231, 11.4], [241, 13.4], [251, 15.4], [262, 17.6]]],
      ['stone', [[296, 8], [310, 7.4], [320, 6.9], [340, 5.85], [350, 5.75], [360, 5.85], [370, 6.6], [379, 8.8]]],
      ['tar', [[319, -9.3], [371, -9.3]]],
    ],
    posts: [[86, 122, 8.55], [129, 178, 8.55], [198, 224, 8.55]], // wooden posts with a rope, at the outer end of the bays
    taken: 0.3, // so many of the bays have a car in them
  },
];
