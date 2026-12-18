const azure = (category, name) => Object.freeze({
  name, url: `/assets/clubs/v02/${category}.glb`, placeholder: false,
});

export const CLUB_VISUALS = Object.freeze({
  'azure-wood': azure('wood', 'Lagoon Driver'),
  'azure-iron': azure('iron', 'Lagoon Cavity Iron'),
  'azure-wedge': azure('wedge', 'Lagoon Wedge'),
  'azure-putter': azure('putter', 'Lagoon Mallet Putter'),
});
