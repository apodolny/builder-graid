import type { DesignOption, Project } from './schema.js';

export type PhotorealStylePreset =
  | 'architectural'
  | 'editorial'
  | 'golden_hour'
  | 'morning_light';

export interface PhotorealPromptInput {
  project: Project;
  option: DesignOption;
  stylePreset: PhotorealStylePreset;
  lightingMood: 'daylight' | 'evening';
  customNotes?: string;
}

export const PHOTOREAL_PRESET_LABELS: Record<
  PhotorealStylePreset,
  { label: string; subtitle: string }
> = {
  architectural: {
    label: 'Clean Architectural',
    subtitle: 'Strict geometry & crisp magazine lighting, minimal styling',
  },
  editorial: {
    label: 'Editorial Styled',
    subtitle: 'Architectural Digest feel with subtle organic styling props',
  },
  golden_hour: {
    label: 'Golden Hour Glow',
    subtitle: 'Warm late-afternoon sunbeams & glowing interior accents',
  },
  morning_light: {
    label: 'Soft Morning Light',
    subtitle: 'Airy natural daylight with gentle diffuse shadows',
  },
};

/**
 * Pure, deterministic architectural photography prompt builder derived directly
 * from the active project's spaceType, finishPalette, placed elements, and lighting mood.
 */
export function buildPhotorealPrompt(input: PhotorealPromptInput): string {
  const { project, option, stylePreset, lightingMood, customNotes } = input;
  const spaceType = project.meta.spaceType ?? 'kitchen';
  const pal = option.finishPalette;
  const elements = option.elements;

  const spaceNoun =
    spaceType === 'closet'
      ? 'custom walk-in closet and dressing room'
      : spaceType === 'exterior'
        ? 'architectural backyard patio and landscaped garden'
        : 'bespoke modern architectural kitchen';

  const features: string[] = [];
  if (spaceType === 'kitchen') {
    if (elements.some((e) => e.doorMechanism === 'pocket')) {
      features.push('tall built-in pocket-door coffee bar / appliance pantry with warm wood interior');
    }
    if (elements.some((e) => e.doorStyle === 'reeded_glass')) {
      features.push('fluted reeded-glass display upper cabinets with subtle interior lighting');
    } else if (elements.some((e) => e.doorStyle === 'glass' || e.doorStyle === 'mullion_glass')) {
      features.push('clear glass display cabinetry');
    }
    if (elements.some((e) => e.category === 'island')) {
      features.push('central kitchen island with stone countertop');
    }
    if (elements.some((e) => e.category === 'furniture')) {
      features.push('adjacent dining area');
    }
  } else if (spaceType === 'closet') {
    if (elements.some((e) => e.type === 'closet_double_hang' || e.type === 'closet_single_hang')) {
      features.push('neatly arranged neutral tailored garments on metallic hanging rods');
    }
    if (elements.some((e) => e.type === 'closet_shoe_tower')) {
      features.push('angled illuminated shoe display shelving');
    }
    if (elements.some((e) => e.type === 'closet_island')) {
      features.push('central glass-top jewelry valet island');
    }
    if (elements.some((e) => e.type === 'closet_drawer_tower')) {
      features.push('built-in millwork drawer stacks with open sweater shelving above');
    }
  } else {
    if (elements.some((e) => e.type === 'pergola')) {
      features.push('architectural cedar louvered pergola casting slatted sunlight shadows');
    }
    if (elements.some((e) => e.type === 'swimming_pool')) {
      features.push('crystalline turquoise plunge pool with honed limestone coping');
    }
    if (elements.some((e) => e.type === 'fire_pit')) {
      features.push('sculpted concrete fire pit with warm crackling flames');
    }
    if (elements.some((e) => e.type === 'outdoor_kitchen')) {
      features.push('built-in stucco and stainless steel outdoor BBQ kitchen');
    }
    if (elements.some((e) => e.type === 'raised_bed' || e.type === 'tree_canopy' || e.type === 'privacy_hedge')) {
      features.push('lush realistic trees, thriving herbs, boxwood hedges, and natural manicured lawn');
    }
  }

  const lightingClause =
    stylePreset === 'golden_hour' || lightingMood === 'evening'
      ? 'Warm golden-hour twilight atmosphere with low amber sun rays, soft warm 2700K architectural accent lighting, and rich depth.'
      : stylePreset === 'morning_light'
        ? 'Soft, airy morning natural daylight streaming gently through windows with clean diffuse shadows and balanced exposure.'
        : 'Crisp natural architectural daylight with physically accurate global illumination, soft contact shadows in cabinet reveals, and realistic material reflections.';

  const stylingClause =
    stylePreset === 'editorial'
      ? 'Elevate into an Architectural Digest editorial photograph with restrained, tasteful organic styling appropriate to the space (without adding or moving any architectural cabinetry, walls, or major fixtures).'
      : 'Keep the space clean, uncluttered, and strictly architectural with minimal props so the millwork, materials, and proportions take center stage.';

  const materialsLine =
    spaceType === 'exterior'
      ? `Materials: ${pal.cabinetColor}; surfaces in ${pal.countertopMaterial}; house facade in ${pal.backsplashMaterial}; matte exterior steel accents.`
      : `Materials: cabinetry in ${pal.cabinetColor}; countertops in ${pal.countertopMaterial}; backsplash/walls in ${pal.backsplashMaterial}; hardware in ${pal.hardwareFinish}.`;

  const lines = [
    `Transform this 3D CAD viewport capture into a hyperrealistic, full-frame architectural photograph of a ${spaceNoun}.`,
    'CRITICAL GEOMETRY RULE: Preserve the exact camera angle, lens perspective, room proportions, wall openings, cabinet widths, door/drawer divisions, open/closed door positions, and placement of every appliance and fixture from the input image. Do not relocate, add, or remove structural elements.',
    materialsLine,
    features.length > 0 ? `Key visible details to render photorealistically: ${features.join('; ')}.` : '',
    lightingClause,
    stylingClause,
    'Shot on a 24mm tilt-shift architectural lens (f/8), razor-sharp vertical lines, realistic wood grain pores, honed stone micro-reflections, natural brushed metal sheen, subtle ambient occlusion, zero CGI artifacts, no text or watermarks.',
    customNotes?.trim() ? `Additional user art direction: ${customNotes.trim()}` : '',
  ].filter(Boolean);

  return lines.join('\n\n');
}
