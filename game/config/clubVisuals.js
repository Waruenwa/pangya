const azure = (category, name) => Object.freeze({
  name, url: `/assets/clubs/v02/${category}.glb`, placeholder: false,
});

export const CLUB_VISUALS = Object.freeze({
  'azure-wood': azure('wood', 'Azure Comet Driver'),
  'azure-iron': azure('iron', 'Azure Cavity Iron'),
  'azure-wedge': azure('wedge', 'Azure Sand Wedge'),
  'azure-putter': azure('putter', 'Azure Blade Putter'),
});
