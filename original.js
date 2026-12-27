window.ORIGINAL = `// ============================================================================
// OCEAN SEA TURTLE v3 — Photorealistic Cinematic GLSL SDF Raymarcher
//
// 100% Pure Mathematical GLSL — ZERO textures, ZERO samplers, ZERO LUTs.
//
// Features:
//   - Refined sea turtle anatomy: smaller head, broad domed Voronoi carapace,
//     anterior nuchal shell collar ridge, leathery circumferential neck folds,
//     dense pebbled neck scales transitioning to bold cheek & flipper plates.
//   - Detailed 6/9-octave rotated FBM ocean-floor terrain with rolling sand
//     ridges, current-carved ripples, and stratified rocky reef outcrops.
//   - Coherent world-space forward swimming across the seabed with propulsion
//     surge synced to each figure-8 hydrofoil downstroke.
//   - Jittered 18-step 3D volumetric god-ray raymarching + 5-step SDF optical
//     thickness subsurface scattering (SSS) for translucent skin & flippers.
//   - Sparse rising 3D procedural air bubbles with Fresnel & specular glints.
//   - Dual-lobe wet PBR GGX + clearcoat specular + chromatic Voronoi caustics.
// ============================================================================

uniform float uTime;
uniform vec2  uResolution;
uniform vec3  uCamPos;
uniform vec3  uCamTarget;
uniform float uCamFov;
uniform float uSwimSpeed;
uniform int   uQuality; // 0 = Fast, 1 = Balanced, 2 = High

// Turtle SDF sculpt controls. Defaults (1.0, or 0.0 for signed offsets)
// reproduce the original turtle exactly.
uniform float uShellDome;        // 0.55 .. 1.45, flatter <-> higher dome
uniform float uShellArea;        // 0.68 .. 1.28, narrower footprint <-> fuller coverage
uniform float uShellLength;      // 0.78 .. 1.25, compact <-> elongated carapace
uniform float uFlipperSize;      // 0.65 .. 1.40, front flipper scale
uniform float uFlipperCurve;     // 0.40 .. 1.70, front flipper sweep / arch
uniform float uRearFlipperSize;  // 0.60 .. 1.45, rear flipper scale
uniform float uSnoutShape;       // -0.45 .. 0.55, blunt <-> tapered snout
uniform float uEyeSpacing;       // 0.75 .. 1.30, eye spacing / width
uniform float uEyeForward;       // -0.35 .. 0.35, eye forward / height
uniform float uHeadSize;         // 0.75 .. 1.30, overall head scale
uniform float uVoronoiScale;     // 0.55 .. 1.80, larger scutes <-> finer cells
uniform float uVoronoiJitter;    // 0.15 .. 1.35, regular plates <-> irregular cells
uniform float uVoronoiDepth;     // 0.30 .. 1.80, softer <-> deeper scute grooves

varying vec2 vUv;

// Material Identifiers
const float MAT_CARAPACE = 1.0;
const float MAT_PLASTRON = 2.0;
const float MAT_SKIN     = 3.0;
const float MAT_FLIPPER  = 4.0;
const float MAT_EYE      = 5.0;
const float MAT_SANDBED  = 6.0;

const float PI = 3.14159265;

// ============================================================================
// 1. MATHEMATICAL UTILITIES & PROCEDURAL NOISE (100% Textureless)
// ============================================================================

mat2 rotate2D(float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return mat2(c, -s, s, c);
}

float hash11(float seed) {
    seed = fract(seed * 0.1031);
    seed *= seed + 33.33;
    seed *= seed + seed;
    return fract(seed);
}

float hash12(vec2 coord) {
    vec3 p3 = fract(vec3(coord.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 coord) {
    vec3 p3 = fract(vec3(coord.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}

float hash13(vec3 coord) {
    coord = fract(coord * 0.1031);
    coord += dot(coord, coord.zyx + 31.32);
    return fract((coord.x + coord.y) * coord.z);
}

vec3 hash33(vec3 coord) {
    coord = fract(coord * vec3(0.1031, 0.1030, 0.0973));
    coord += dot(coord, coord.yxz + 33.33);
    return fract((coord.xxy + coord.yxx) * coord.zyx);
}

float valueNoise2D(vec2 coord) {
    vec2 cell = floor(coord);
    vec2 frac = fract(coord);
    vec2 u = frac * frac * (3.0 - 2.0 * frac);

    float n00 = hash12(cell + vec2(0.0, 0.0));
    float n10 = hash12(cell + vec2(1.0, 0.0));
    float n01 = hash12(cell + vec2(0.0, 1.0));
    float n11 = hash12(cell + vec2(1.0, 1.0));
    return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
}

float valueNoise3D(vec3 coord) {
    vec3 cell = floor(coord);
    vec3 frac = fract(coord);
    vec3 u = frac * frac * (3.0 - 2.0 * frac);

    float n000 = hash13(cell + vec3(0.0, 0.0, 0.0));
    float n100 = hash13(cell + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(cell + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(cell + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(cell + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(cell + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(cell + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(cell + vec3(1.0, 1.0, 1.0));

    return mix(
        mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
        mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
        u.z
    );
}

const mat2 FBM_ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm2D(vec2 coord) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
        sum += amp * valueNoise2D(coord);
        coord = FBM_ROT * coord * 2.03 + vec2(17.1, 31.7);
        amp *= 0.5;
    }
    return sum;
}

float fbm3D(vec3 coord) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
        sum += amp * valueNoise3D(coord);
        coord = coord * 2.02 + vec3(13.7, 29.3, 41.1);
        amp *= 0.5;
    }
    return sum;
}

// 6-octave rotated FBM for rich MdBGzG-style seabed terrain heightfield
float fbmTerrain6(vec2 coord) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 6; i++) {
        sum += amp * valueNoise2D(coord);
        coord = FBM_ROT * coord * 2.02 + vec2(23.1, 11.7);
        amp *= 0.50;
    }
    return sum;
}

// Ridged multifractal noise for stratified underwater limestone reef outcrops
float ridgedFbm4(vec2 coord) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
        float n = 1.0 - abs(valueNoise2D(coord) * 2.0 - 1.0);
        sum += amp * n * n;
        coord = FBM_ROT * coord * 2.06 + vec2(7.3, 19.4);
        amp *= 0.48;
    }
    return sum;
}

// Exact 2-pass Voronoi (Worley) cellular distance-to-edge map
// Returns vec3(distanceToEdge, cellId, distanceToCellCenter)
vec3 voronoiWorley2D(vec2 coord, float jitter) {
    vec2 baseCell = floor(coord);
    vec2 localPos = fract(coord);

    vec2 bestOffset = vec2(0.0);
    vec2 bestVec = vec2(0.0);
    float minDistSq = 8.0;
    float bestCellId = 0.0;

    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 neighbor = vec2(float(i), float(j));
            vec2 siteJitter = mix(vec2(0.5), 0.12 + 0.76 * hash22(baseCell + neighbor), jitter);
            vec2 toSite = neighbor + siteJitter - localPos;
            float distSq = dot(toSite, toSite);
            if (distSq < minDistSq) {
                minDistSq = distSq;
                bestVec = toSite;
                bestOffset = neighbor;
                bestCellId = hash12(baseCell + neighbor);
            }
        }
    }

    float edgeDist = 8.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 neighbor = bestOffset + vec2(float(i), float(j));
            vec2 siteJitter = mix(vec2(0.5), 0.12 + 0.76 * hash22(baseCell + neighbor), jitter);
            vec2 toSite = neighbor + siteJitter - localPos;
            vec2 diff = toSite - bestVec;
            if (dot(diff, diff) > 0.0001) {
                edgeDist = min(edgeDist, dot(0.5 * (bestVec + toSite), normalize(diff)));
            }
        }
    }

    return vec3(edgeDist, bestCellId, sqrt(minDistSq));
}

// Animated Voronoi optical focal ridge for sharp refractive underwater caustics
float voronoiCausticRidge(vec2 coord, float animTime) {
    vec2 baseCell = floor(coord);
    vec2 localPos = fract(coord);

    float d1 = 8.0;
    float d2 = 8.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 neighbor = vec2(float(i), float(j));
            vec2 rnd = hash22(baseCell + neighbor);
            vec2 animatedSite = 0.5 + 0.42 * sin(animTime + 6.2831853 * rnd);
            vec2 toSite = neighbor + animatedSite - localPos;
            float dist = length(toSite);
            if (dist < d1) {
                d2 = d1;
                d1 = dist;
            } else if (dist < d2) {
                d2 = dist;
            }
        }
    }
    return exp(-(d2 - d1) * 8.5);
}

// ============================================================================
// 2. SDF PRIMITIVES & SMOOTH BOOLEAN OPERATORS
// ============================================================================

float smoothMin(float distA, float distB, float blendRadius) {
    float h = clamp(0.5 + 0.5 * (distB - distA) / blendRadius, 0.0, 1.0);
    return mix(distB, distA, h) - blendRadius * h * (1.0 - h);
}

float smoothMax(float distA, float distB, float blendRadius) {
    return -smoothMin(-distA, -distB, blendRadius);
}

float sdEllipsoid(vec3 point, vec3 radii) {
    float k0 = length(point / radii);
    float k1 = length(point / (radii * radii));
    return k0 * (k0 - 1.0) / max(k1, 0.0001);
}

float sdTaperedCapsule(vec3 point, vec3 startPos, vec3 endPos, float startRadius, float endRadius) {
    vec3 toPoint = point - startPos;
    vec3 segment = endPos - startPos;
    float t = clamp(dot(toPoint, segment) / dot(segment, segment), 0.0, 1.0);
    return length(toPoint - segment * t) - mix(startRadius, endRadius, t);
}

// ============================================================================
// 3. COHERENT SWIMMING KINEMATICS & WORLD-SPACE FORWARD TRAVEL
// ============================================================================

float getSwimPhase() {
    // ~5.0-second majestic sea turtle stroke cycle (2*PI / 5.0 = 1.2566 rad/s)
    return uTime * uSwimSpeed * 1.2566;
}

// Asymmetric stroke wave: ~2s sweeping downward power stroke, ~3s graceful feathered recovery
float asymmetricStroke(float ph) {
    return sin(ph + 0.28 * sin(ph));
}

// Organic wandering & steering intent: combines two incommensurate slow waves
// (~13s and ~21s periods) with a smooth deadzone hold so the turtle glides
// straight most of the time and occasionally initiates a graceful left/right turn.
float evaluateSwimTurnSignal(float t) {
    float w1 = sin(t * (2.0 * PI / 13.0) + 0.55);
    float w2 = sin(t * (2.0 * PI / 21.0) - 0.85);
    float raw = 0.62 * w1 + 0.38 * w2;
    float mag = smoothstep(0.22, 0.86, abs(raw));
    return sign(raw) * mag;
}

// Returns vec3(headTurnYaw, bodyRollBank, bodySteerYaw) in radians.
// Neck & head lead the turn FIRST (~0.68s ahead, looking ~14 deg into the turn),
// followed by a delayed banking roll (~9.5 deg tilt) and gentle body steering yaw (~6.5 deg).
vec3 evaluateSwimTurn(float time) {
    float t = time * uSwimSpeed;
    float leadSignal   = evaluateSwimTurnSignal(t + 0.68);
    float followSignal = evaluateSwimTurnSignal(t);

    float headTurnYaw  = leadSignal   * 0.250; // ~14.3 deg neck-first look into turn
    float bodyRollBank = followSignal * 0.168; // ~9.6 deg graceful shell banking tilt
    float bodySteerYaw = followSignal * 0.115; // ~6.6 deg gentle body steering yaw
    return vec3(headTurnYaw, bodyRollBank, bodySteerYaw);
}

// Total forward distance swum across the seabed (clearly scrolling glide + power-stroke surge!)
float getSwimTravelZ() {
    float ph = getSwimPhase();
    return uTime * uSwimSpeed * 1.80 - 0.22 * cos(ph - 0.35);
}

// Smooth, low-frequency leathery circumferential neck pleats (3-4 broad folds, zero jagged noise)
float evaluateNeckPleatWave(vec3 p) {
    return sin((p.z - 0.72) * 54.0 + 0.45 * sin(p.y * 6.0) + 0.30 * cos(p.x * 5.0));
}

// Converts a tracking-frame point into the turtle's heaving, pitching, banking & steering body space
vec3 transformToTurtleBodySpace(vec3 worldPos) {
    float phase = getSwimPhase();
    vec3  turn  = evaluateSwimTurn(uTime);
    vec3 localPos = worldPos;

    // Natural buoyancy heave (~0.10) & subtle forward-aft glide surge synced to flipper power stroke
    localPos.y -= -0.102 * sin(phase - 0.55);
    localPos.z -=  0.055 * cos(phase - 0.30);

    // Graceful pitch tilt (~4.1 deg), banking roll into turns, and gentle steering yaw
    float bodyPitch = 0.072 * cos(phase - 0.45);
    float bodyRoll  = 0.022 * sin(phase * 0.50) + turn.y;
    float bodyYaw   = turn.z;
    localPos.xz = rotate2D(bodyYaw)   * localPos.xz;
    localPos.yz = rotate2D(bodyPitch) * localPos.yz;
    localPos.xy = rotate2D(bodyRoll)  * localPos.xy;
    return localPos;
}

// Converts a body-space point into the neck-led head frame (keeps head/neck scales & pleats locked during turns)
vec3 transformToHeadSpace(vec3 bodyPos) {
    float phase = getSwimPhase();
    vec3  turn  = evaluateSwimTurn(uTime);
    vec3 headFrame = bodyPos - vec3(0.0, 0.035, 0.72);
    float headNod  = -0.075 * cos(phase - 0.55) - 0.028 * sin(phase - 0.20);
    float headYaw  =  0.030 * sin(phase * 0.50 + 0.40) + turn.x;
    headFrame.yz   = rotate2D(headNod) * headFrame.yz;
    headFrame.xz   = rotate2D(headYaw) * headFrame.xz;
    return headFrame + vec3(0.0, 0.035, 0.72);
}

// ============================================================================
// 4. VORONOI (WORLEY) CARAPACE SCUTE MAP
// ============================================================================

vec4 evaluateCarapaceVoronoiScutes(vec3 bodyPos) {
    float normZ = (bodyPos.z + 0.16) / 1.10;
    float widthProfile = 0.85 + 0.19 * smoothstep(-0.85, 0.40, normZ);
    vec2 shellUV = vec2(bodyPos.x / (0.95 * widthProfile), normZ);

    vec2 organicWarp = vec2(
        fbm2D(shellUV * 2.8 + vec2(4.1, 1.7)) - 0.5,
        fbm2D(shellUV * 2.8 + vec2(9.3, 6.2)) - 0.5
    ) * 0.052;
    vec2 warpedUV = shellUV + organicWarp;

    // Continuous bilateral Voronoi (Worley) scute layout across the dome
    vec2 symUV = vec2(abs(warpedUV.x), warpedUV.y);
    vec2 voronoiCoord = symUV * vec2(2.35, 2.85) * max(uVoronoiScale, 0.20) + vec2(0.35, 0.22);

    float voronoiJitter = clamp(0.72 * uVoronoiJitter, 0.02, 1.0);
    vec3 voronoiData    = voronoiWorley2D(voronoiCoord, voronoiJitter);
    float innerSeamDist = voronoiData.x * 0.34;
    float innerCellId   = hash11(voronoiData.y * 19.3 + (warpedUV.x < 0.0 ? 7.1 : 0.0));
    float innerCenterD  = voronoiData.z;

    // Compact marginal rim strictly along the lower flared lip
    float radialRim   = length(warpedUV);
    float rimSeamDist = abs(bodyPos.y - 0.045);
    float isMarginal  = smoothstep(0.055, 0.025, bodyPos.y) * smoothstep(0.70, 0.84, radialRim);

    float rimAngle = atan(warpedUV.x, warpedUV.y);
    float marginalCount = 22.0;
    float rimPhase = fract((rimAngle / 6.2831853 + 0.5) * marginalCount);
    float marginalId = hash11(floor((rimAngle / 6.2831853 + 0.5) * marginalCount) * 2.17 + 11.3);
    float marginalSeam = min(rimPhase, 1.0 - rimPhase) * (6.2831853 / marginalCount) * max(radialRim, 0.78);

    float finalSeam   = mix(min(innerSeamDist, rimSeamDist), min(marginalSeam, rimSeamDist), isMarginal);
    float finalCellId = mix(innerCellId, marginalId, isMarginal);
    float finalCenter = mix(innerCenterD, clamp((0.05 - bodyPos.y) * 9.0, 0.0, 1.0), isMarginal);

    return vec4(finalSeam, finalCellId, clamp(finalCenter, 0.0, 1.4), isMarginal);
}

// ============================================================================
// 5. ANATOMICAL TURTLE SDF (Smaller Head, Broad Carapace, Neck-to-Shell Ridge)
// ============================================================================

vec3 signedDistanceFrontFlipper(vec3 bodyPos) {
    float phase = getSwimPhase();

    vec3 shoulderPivot = vec3(0.58, -0.03, 0.48);
    vec3 localP = vec3(abs(bodyPos.x) - shoulderPivot.x, bodyPos.y - shoulderPivot.y, bodyPos.z - shoulderPivot.z);

    localP.xz = rotate2D(-0.15) * localP.xz;

    // 1. Primary shoulder flapping stroke with subtle asymmetric turning bias
    // (outer flipper sweeps slightly deeper to power the banked turn)
    float sideSign = (bodyPos.x >= 0.0) ? 1.0 : -1.0;
    float turnFollow = evaluateSwimTurnSignal(uTime * uSwimSpeed);
    float turnAsymBias = -sideSign * turnFollow * 0.105;
    float baseFlapAngle = asymmetricStroke(phase) * 0.54 + 0.08 + turnAsymBias;
    localP.xy = rotate2D(-baseFlapAngle) * localP.xy;

    float flipperScale = max(uFlipperSize, 0.20);
    localP /= flipperScale;
    float flipperLength = 1.66;
    float spanU = clamp(localP.x / flipperLength, 0.0, 1.0);

    // 2. Progressive spanwise hydrofoil flex (tip gracefully lags shoulder)
    float spanwiseLag = (asymmetricStroke(phase - spanU * 1.15) - asymmetricStroke(phase)) * 0.42 * pow(spanU, 1.40);
    float naturalArch = -0.10 * pow(spanU, 1.75) * uFlipperCurve;
    localP.y -= (spanwiseLag + naturalArch);

    // 3. Sweeping crescent curve backward + figure-8 fore-aft sweep
    float crescentCurveZ = (-0.64 * pow(spanU, 1.50) + 0.17 * sin(spanU * PI)) * uFlipperCurve;
    float figureEightZ   = cos(phase - spanU * 0.85) * 0.22 * spanU;
    localP.z -= (crescentCurveZ + figureEightZ);

    // 4. Hydrodynamic feathering twist
    float featherTwist = cos(phase - spanU * 0.90) * 0.34 * spanU - 0.10 * spanU;
    localP.yz = rotate2D(-featherTwist) * localP.yz;

    // 5. Streamlined airfoil chord & thickness
    float bladeArch = sin(pow(spanU, 0.70) * PI);
    float chordHalfWidth = (0.18 + 0.15 * bladeArch) * (1.0 - 0.56 * pow(spanU, 2.4)) + 0.055 * (1.0 - spanU);

    float leadingEdgeBias = smoothstep(-chordHalfWidth, chordHalfWidth, localP.z);
    float bladeThickness  = mix(0.118, 0.025, pow(spanU, 0.62)) * mix(0.54, 1.25, leadingEdgeBias);

    float normChord = clamp(localP.z / max(chordHalfWidth, 0.04), -1.0, 1.0);
    float camberedY = localP.y - 0.018 * (1.0 - normChord * normChord) * (1.0 - 0.5 * spanU);

    float spanClampDist = max(max(-localP.x, localP.x - flipperLength), 0.0);
    vec2 sectionRadii = vec2(max(bladeThickness, 0.014), max(chordHalfWidth, 0.04));
    float sectionDist = (length(vec2(camberedY, localP.z) / sectionRadii) - 1.0) * min(sectionRadii.x, sectionRadii.y);

    float bladeDist    = length(vec2(spanClampDist, max(sectionDist, 0.0))) + min(max(spanClampDist, sectionDist), 0.0) - 0.014;
    float shoulderDist = sdEllipsoid(vec3(localP.x + 0.08, localP.y - 0.02, localP.z), vec3(0.28, 0.16, 0.22));
    float combinedDist = smoothMin(bladeDist, shoulderDist, 0.11);

    float wrapAngle = atan(camberedY / max(bladeThickness, 0.015), localP.z / max(chordHalfWidth, 0.04));
    // Domain scaling and stronger sweep both increase the SDF slope; keep the
    // returned distance conservative so sphere tracing cannot overstep.
    float curveSafety = 1.0 / (1.0 + 0.70 * max(uFlipperCurve - 1.0, 0.0));
    return vec3(combinedDist * 0.66 * flipperScale * curveSafety, spanU, wrapAngle);
}

vec3 signedDistanceRearFlipper(vec3 bodyPos) {
    float phase = getSwimPhase();
    vec3 hipPivot = vec3(0.44, -0.06, -0.94);
    vec3 localP = vec3(abs(bodyPos.x) - hipPivot.x, bodyPos.y - hipPivot.y, bodyPos.z - hipPivot.z);

    localP.xz = rotate2D(0.46) * localP.xz;
    float rudderWave = sin(phase - 1.9) * 0.15 - 0.08;
    localP.yz = rotate2D(rudderWave) * localP.yz;

    float rearScale = max(uRearFlipperSize, 0.20);
    localP /= rearScale;
    float rearLength = 0.68;
    float spanU = clamp(-localP.z / rearLength, 0.0, 1.0);
    localP.y -= sin(phase - 1.9 - spanU * 0.9) * 0.06 * spanU * spanU;
    localP.x -= 0.08 * sin(spanU * PI);

    float chordHalfWidth = (0.12 + 0.095 * sin(pow(spanU, 0.75) * PI)) * (1.0 - 0.42 * pow(spanU, 2.5)) + 0.035 * (1.0 - spanU);
    float bladeThickness = mix(0.065, 0.020, pow(spanU, 0.65));

    float spanClampDist = max(max(localP.z, -localP.z - rearLength), 0.0);
    vec2 sectionRadii = vec2(chordHalfWidth, bladeThickness);
    float sectionDist = (length(vec2(localP.x, localP.y) / sectionRadii) - 1.0) * min(sectionRadii.x, sectionRadii.y);
    float rearDist = length(vec2(spanClampDist, max(sectionDist, 0.0))) + min(max(spanClampDist, sectionDist), 0.0) - 0.01;

    float wrapAngle = atan(localP.y / max(bladeThickness, 0.015), localP.x / max(chordHalfWidth, 0.04));
    return vec3(rearDist * 0.75 * rearScale, spanU, wrapAngle);
}

// Master Turtle SDF: returns vec4(signedDistance, materialId, paramA, paramB)
vec4 mapTurtle(vec3 worldPos) {
    vec3 bodyPos = transformToTurtleBodySpace(worldPos);
    float phase  = getSwimPhase();

    // --- A. GRAND DOMED CARAPACE + ANTERIOR NUCHAL COLLAR RIDGE (Photo-Faithful!) ---
    float normZ = (bodyPos.z + 0.16) / 1.10;
    float widthProfile = 0.85 + 0.19 * smoothstep(-0.85, 0.40, normZ);
    float rearSlope    = -0.08 * smoothstep(-0.10, -1.00, normZ);

    vec3 shellPos = bodyPos - vec3(0.0, 0.02 + rearSlope, -0.16);
    shellPos.x /= widthProfile;

    // Broad, majestic domed carapace.
    // Scale the sample point, then multiply the distance by the smallest axis
    // scale so the result stays a conservative distance bound.
    float shellArea = max(uShellArea, 0.20);
    float shellLength = max(uShellLength, 0.20);
    float shellDome = max(uShellDome, 0.20);
    float shellLipschitz = min(shellArea, min(shellArea * shellLength, shellDome));
    vec3 domeSample = shellPos - vec3(0.0, -0.04, 0.0);
    domeSample.x /= shellArea;
    domeSample.y /= shellDome;
    domeSample.z /= shellArea * shellLength;
    float domeDist = sdEllipsoid(domeSample, vec3(0.95, 0.66, 1.12)) * shellLipschitz;
    float dorsalKeel = 0.024 * exp(-shellPos.x * shellPos.x * 15.0) * smoothstep(1.08, 0.0, abs(shellPos.z));
    domeDist -= dorsalKeel * shellLipschitz;

    // Flared marginal rim around the perimeter
    float radialFactor = length(shellPos.xz / vec2(0.95, 1.12));
    float rimFlare = 0.050 * exp(-pow((shellPos.y + 0.025) * 8.5, 2.0)) * smoothstep(0.42, 0.88, radialFactor);
    domeDist -= rimFlare * shellLipschitz;

    // Pronounced anterior nuchal collar ridge arching cleanly over the neck opening!
    // Matches the curved rolled shell lip framing the neck in the reference photograph.
    vec3 collarRel = bodyPos - vec3(0.0, 0.075, 0.835);
    float collarArchR = length(vec2(collarRel.x * 0.86, max(collarRel.y, -0.05) * 1.15));
    float collarDist  = length(vec2(collarArchR - 0.255, collarRel.z + 0.06 * collarRel.x * collarRel.x)) - 0.052;
    // Keep collar arch only along the upper/side rim of the neck opening
    collarDist = smoothMax(collarDist, -(bodyPos.y + 0.05), 0.03);
    domeDist = smoothMin(domeDist, collarDist, 0.055);

    // Carve subtle recessed dark neck-opening pocket just inside the anterior collar lip
    float neckPocket = sdEllipsoid(bodyPos - vec3(0.0, 0.02, 0.86), vec3(0.24, 0.19, 0.15));
    float carapaceDist = smoothMax(domeDist, -(shellPos.y + 0.080), 0.055);
    carapaceDist = smoothMax(carapaceDist, -neckPocket, 0.022);

    // Physical carved Voronoi scute grooves & beveled pillowing directly in the SDF
    if (carapaceDist < 0.065) {
        vec4 scute = evaluateCarapaceVoronoiScutes(bodyPos);
        float grooveCut   = (1.0 - smoothstep(0.0, 0.017, scute.x)) * 0.0080 * uVoronoiDepth;
        float scutePillow = smoothstep(0.0, 0.085, scute.x) * 0.0055 * uVoronoiDepth;
        carapaceDist += grooveCut - scutePillow;
    }

    vec4 bestHit = vec4(carapaceDist, MAT_CARAPACE, 0.0, 0.0);

    // --- B. PLASTRON ---
    vec3 bellyPos = bodyPos - vec3(0.0, -0.085, -0.12);
    bellyPos.x /= (0.86 + 0.12 * smoothstep(-0.80, 0.40, normZ));
    float bellyArea = max(uShellArea, 0.20);
    float bellyLength = max(uShellLength, 0.20);
    float bellyDome = max(uShellDome, 0.20);
    bellyPos.x /= bellyArea;
    bellyPos.y /= bellyDome;
    bellyPos.z /= bellyArea * bellyLength;
    float bellyLipschitz = min(bellyArea, min(bellyArea * bellyLength, bellyDome));
    float plastronDist = sdEllipsoid(bellyPos, vec3(0.78, 0.215, 0.92)) * bellyLipschitz;
    plastronDist = smoothMax(plastronDist, -(bellyPos.y + 0.18), 0.06);
    plastronDist = smoothMax(plastronDist,  bellyPos.y - 0.03, 0.05);

    if (plastronDist < bestHit.x) {
        bestHit = vec4(plastronDist, MAT_PLASTRON, 0.0, 0.0);
    }

    // --- C. SMALLER PROPORTIONAL HEAD & LEATHERY RIDGED NECK COLLAR ---
    // Neck & head lead turns FIRST (~0.68s ahead of shell banking roll)
    vec3 headFrame = transformToHeadSpace(bodyPos);

    // Muscular curved neck emerging cleanly from beneath the nuchal shell collar
    float neckDist = sdTaperedCapsule(headFrame, vec3(0.0, -0.01, 0.62), vec3(0.0, 0.095, 1.11), 0.228, 0.168);

    // Smooth circumferential leathery collar ridge + 3-4 broad, low-frequency pleats (zero jagged noise)
    float collarCuff = 0.024 * exp(-pow((headFrame.z - 0.80) * 9.5, 2.0));
    float pleatMask  = smoothstep(0.67, 0.78, headFrame.z) * smoothstep(1.12, 0.95, headFrame.z);
    float neckPleats = 0.0062 * evaluateNeckPleatWave(headFrame) * pleatMask;
    neckDist = neckDist - collarCuff + neckPleats;

    // Slightly smaller, more realistic sea turtle head (~16% smaller than v2!)
    vec3 headLocal = headFrame - vec3(0.0, 0.135, 1.275);
    float headScale = max(uHeadSize, 0.20);
    vec3 headShape = headLocal / headScale;

    // Snout: negative = blunter and rounder, positive = longer and more tapered.
    float snout = clamp(uSnoutShape, -0.45, 0.55);
    float snoutStretch = 1.0 + 0.42 * snout;
    if (headShape.z > 0.0) headShape.z /= snoutStretch;
    float taperEnd = clamp(0.67 - 0.30 * snout, 0.42, 0.92);
    float snoutTaper = mix(1.0, taperEnd, smoothstep(-0.04, 0.28, headShape.z));
    float craniumDist = sdEllipsoid(vec3(headShape.x / snoutTaper, headShape.y, headShape.z), vec3(0.186, 0.166, 0.278));

    float beakForward = 0.215 + 0.070 * snout;
    float beakWidth = 0.098 * (1.0 - 0.16 * snout);
    float upperBeakDist = sdEllipsoid(headShape - vec3(0.0, -0.028, beakForward), vec3(beakWidth, 0.080, 0.114 + 0.045 * snout));
    float headDist = smoothMin(craniumDist, upperBeakDist, 0.062);

    float lowerJawDist = sdEllipsoid(headShape - vec3(0.0, -0.078, 0.065), vec3(0.138, 0.088, 0.205));
    headDist = smoothMin(headDist, lowerJawDist, 0.055);

    vec3 browLocal = vec3(abs(headShape.x) - 0.120, headShape.y - 0.080, headShape.z - 0.070);
    float browDist = sdEllipsoid(browLocal, vec3(0.052, 0.036, 0.090));
    headDist = smoothMin(headDist, browDist, 0.042);

    // Crisp mouth seam
    vec3 mouthPos = vec3(abs(headShape.x), headShape.y + 0.052 - 0.020 * smoothstep(0.08, 0.26, headShape.z), headShape.z - 0.165);
    float mouthGroove = sdEllipsoid(mouthPos, vec3(0.162, 0.0085, 0.145));
    headDist = smoothMax(headDist, -mouthGroove, 0.009);

    // Recessed nostril dimples
    vec3 nostrilPos = vec3(abs(headShape.x) - 0.038, headShape.y - 0.037, headShape.z - (0.264 + 0.060 * snout));
    headDist = smoothMax(headDist, -(length(nostrilPos) - 0.016), 0.008);

    // Eye socket + sculpted almond upper/lower eyelids
    vec3 eyeCenter = vec3(0.129 * uEyeSpacing, 0.032 + uEyeForward * 0.055, 0.085 + uEyeForward * 0.110);
    vec3 eyeOffset = vec3(abs(headShape.x) - eyeCenter.x, headShape.y - eyeCenter.y, headShape.z - eyeCenter.z);
    float socketDist = sdEllipsoid(eyeOffset - vec3(0.015, 0.0, 0.0), vec3(0.054, 0.044, 0.060));
    headDist = smoothMax(headDist, -socketDist, 0.010);

    float upperLid = sdEllipsoid(eyeOffset - vec3(0.008,  0.038, 0.002), vec3(0.036, 0.017, 0.056));
    float lowerLid = sdEllipsoid(eyeOffset - vec3(0.006, -0.036, 0.000), vec3(0.034, 0.015, 0.052));
    headDist = smoothMin(headDist, min(upperLid, lowerLid), 0.015);

    float snoutLipschitz = min(1.0, snoutStretch);
    headDist *= headScale * snoutLipschitz;
    float skinDist = smoothMin(neckDist, headDist, 0.072);

    float tailSway = sin(phase - 2.30) * 0.05;
    float tailDist = sdTaperedCapsule(bodyPos, vec3(0.0, -0.075, -0.98), vec3(tailSway, -0.105, -1.40), 0.095, 0.022);
    skinDist = min(skinDist, tailDist);

    // --- D. FRONT & REAR FLIPPERS ---
    vec3 frontFlipper = signedDistanceFrontFlipper(bodyPos);
    vec3 rearFlipper  = signedDistanceRearFlipper(bodyPos);

    float flipperDist = min(frontFlipper.x, rearFlipper.x);
    float flipperU = (frontFlipper.x < rearFlipper.x) ? frontFlipper.y : rearFlipper.y;
    float flipperV = (frontFlipper.x < rearFlipper.x) ? frontFlipper.z : rearFlipper.z;

    float organicJoin = smoothMin(skinDist, flipperDist, 0.055);
    if (organicJoin < bestHit.x) {
        if (flipperDist < skinDist + 0.015) {
            bestHit = vec4(organicJoin, MAT_FLIPPER, flipperU, flipperV);
        } else {
            bestHit = vec4(organicJoin, MAT_SKIN, headLocal.z, headLocal.y);
        }
    }

    // --- E. GLOSSY OBSIDIAN EYES ---
    vec3 eyeballLocal = eyeOffset - vec3(0.004, 0.0, 0.002);
    float eyeballDist = sdEllipsoid(eyeballLocal, vec3(0.044, 0.040, 0.049)) * headScale;
    if (eyeballDist < bestHit.x) {
        bestHit = vec4(eyeballDist, MAT_EYE, eyeballLocal.y, eyeballLocal.z);
    }

    return bestHit;
}

// ============================================================================
// 6. DETAILED MULTI-OCTAVE FBM TERRAIN SEA BED (MdBGzG-Style + Reef Outcrops)
//    Scrolls coherently in world space as the turtle swims forward!
// ============================================================================

// Returns vec2(terrainHeight, rockOutcropMask)
vec2 evaluateSeabedData(vec2 xz) {
    // Scroll seabed coherently backward (-Z) as the turtle swims forward (+Z)
    vec2 worldXZ = xz + vec2(0.0, getSwimTravelZ());

    // 1. Broad rolling underwater sand hills & valleys (6-octave rotated FBM)
    float macroTerrain = (fbmTerrain6(worldXZ * 0.175 + vec2(2.3, 5.1)) - 0.5) * 1.65;

    // 2. Natural rocky reef-limestone outcrops & boulders emerging on higher ridges
    float rockZone = fbm2D(worldXZ * 0.28 + vec2(11.4, 3.8));
    float rockMask = smoothstep(0.46, 0.70, rockZone);
    float crags    = ridgedFbm4(worldXZ * 0.52 + vec2(4.7, 8.2));
    float reefHeight = rockMask * (0.32 + 0.68 * crags);

    // 3. Fine directional ocean-current sand ripples on the sandy channels
    float rippleWarp = fbm2D(worldXZ * 0.62) * 3.1;
    float sandRipples = (sin(worldXZ.x * 3.9 + worldXZ.y * 2.3 + rippleWarp) * 0.052
                      +  sin(worldXZ.x * 8.6 - worldXZ.y * 3.5 + rippleWarp * 1.3) * 0.015)
                      * (1.0 - rockMask * 0.85);

    // Subtle bowl framing in far distance
    float distRise = smoothstep(8.0, 26.0, length(xz)) * 0.35;
    float totalH = -2.25 + macroTerrain + reefHeight + sandRipples + distRise;
    return vec2(totalH, clamp(rockMask * (0.55 + 0.65 * crags), 0.0, 1.0));
}

float evaluateSeabedHeight(vec2 xz) {
    return evaluateSeabedData(xz).x;
}

// High-detail 9-octave terrain normal (6 base + 3 micro-detail octaves, MdBGzG style!)
vec3 calculateSeabedNormal(vec3 worldPos, float dist, float rockMask) {
    float eps = max(0.012, 0.0032 * dist);
    float hL = evaluateSeabedHeight(worldPos.xz - vec2(eps, 0.0));
    float hR = evaluateSeabedHeight(worldPos.xz + vec2(eps, 0.0));
    float hD = evaluateSeabedHeight(worldPos.xz - vec2(0.0, eps));
    float hU = evaluateSeabedHeight(worldPos.xz + vec2(0.0, eps));
    vec3 n = normalize(vec3(hL - hR, 2.0 * eps, hD - hU));

    // Add 3 extra high-frequency octaves of sand-grain / stratified limestone micro-relief
    if (dist < 16.0) {
        vec2 wXZ = worldPos.xz + vec2(0.0, getSwimTravelZ());
        float freq = mix(16.0, 7.5, rockMask);
        float amp  = mix(0.09, 0.24, rockMask) * smoothstep(16.0, 2.5, dist);
        float dx = fbm2D((wXZ + vec2(0.025, 0.0)) * freq) - fbm2D((wXZ - vec2(0.025, 0.0)) * freq);
        float dz = fbm2D((wXZ + vec2(0.0, 0.025)) * freq) - fbm2D((wXZ - vec2(0.0, 0.025)) * freq);
        n = normalize(n - vec3(dx, 0.0, dz) * amp * 4.5);
    }
    return n;
}

float raymarchSeabed(vec3 rayOrigin, vec3 rayDir, float maxDist) {
    if (rayDir.y > 0.08) return -1.0;

    float t = 0.4;
    if (rayOrigin.y > -0.95 && rayDir.y < -0.02) {
        t = max(t, (-0.95 - rayOrigin.y) / rayDir.y);
    }

    int maxSteps = (uQuality == 0) ? 52 : ((uQuality == 1) ? 74 : 96);
    float prevT = t;

    for (int i = 0; i < 96; i++) {
        if (i >= maxSteps || t > maxDist) break;
        vec3 p = rayOrigin + rayDir * t;
        float h = evaluateSeabedHeight(p.xz);
        float diff = p.y - h;
        if (diff < 0.004 * (1.0 + 0.14 * t)) {
            float lo = prevT;
            float hi = t;
            for (int r = 0; r < 4; r++) {
                float mid = 0.5 * (lo + hi);
                vec3 mp = rayOrigin + rayDir * mid;
                if (mp.y - evaluateSeabedHeight(mp.xz) < 0.0) hi = mid;
                else lo = mid;
            }
            return 0.5 * (lo + hi);
        }
        prevT = t;
        t += max(0.045, diff * 0.46);
    }
    return -1.0;
}

// ============================================================================
// 7. COHERENT WORLD-SPACE CHROMATIC UNDERWATER CAUSTICS
// ============================================================================

float causticNetworkScalar(vec2 uv, float t) {
    vec2 warp = vec2(
        sin(uv.y * 1.9 + t * 0.85) + cos(uv.x * 1.3 - t * 0.65),
        cos(uv.x * 2.1 - t * 0.75) + sin(uv.y * 1.5 + t * 0.90)
    ) * 0.16;

    float netA = voronoiCausticRidge(uv * 1.00 + warp + vec2( t * 0.14, -t * 0.09), t * 1.25);
    float netB = voronoiCausticRidge(uv * 1.58 - warp * 0.8 + vec2(-t * 0.11,  t * 0.13), t * 1.55 + 2.4);

    float web = netA * 0.78 + netB * 0.52 + netA * netB * 0.85;
    return clamp(pow(web, 1.35), 0.0, 2.2);
}

vec3 evaluateUnderwaterCausticsRGB(vec3 worldPos, vec3 sunDir) {
    // Scroll caustics coherently with world-space forward travel!
    vec3 wPos = worldPos + vec3(0.0, 0.0, getSwimTravelZ());
    vec2 projUV = (wPos.xz - wPos.y * (sunDir.xz / max(sunDir.y, 0.25))) * 0.88;
    float t = uTime * 0.78;

    vec2 disp = vec2(0.022, -0.014);
    float r = causticNetworkScalar(projUV + disp, t);
    float g = causticNetworkScalar(projUV,        t);
    float b = causticNetworkScalar(projUV - disp, t);

    return vec3(r * 0.84, g * 1.15, b * 1.22);
}

// ============================================================================
// 8. PROCEDURAL SURFACE MAPS, WEATHERED MICRO-BUMP & MATERIALS
// ============================================================================

struct SurfaceMaterial {
    vec3  albedo;
    float roughness;
    float clearcoatWeight;
    float clearcoatRough;
    float subsurfaceWeight;
    float cavityAO;
};

vec2 computeFlipperScaleUV(float spanU, float wrapAngle, out float leadingEdgeMask) {
    float edgeFraction = abs(wrapAngle) / PI;
    leadingEdgeMask = 1.0 - smoothstep(0.06, 0.62, edgeFraction);
    // Finer denser pebbled scales near the shoulder/armpit (spanU < 0.22), bolder plates mid-leading edge!
    float shoulderFine = mix(1.55, 1.0, smoothstep(0.0, 0.26, spanU));
    vec2 baseUV = vec2(spanU * 18.0, wrapAngle * 2.65) * mix(1.0, 0.60, leadingEdgeMask) * shoulderFine;
    baseUV += (vec2(fbm2D(baseUV * 0.45), fbm2D(baseUV * 0.45 + vec2(5.3, 2.7))) - 0.5) * 0.44;
    return baseUV;
}

// Cranial scale plates: larger polygonal prefrontal / supraocular / temporal plates
// on the crown and cheeks, blending into smaller pebbled scales toward the neck.
// Returns vec3(seamDistance, cellId, distanceToCellCenter).
vec3 evaluateHeadNeckVoronoi(vec3 headPos, float headLocalZ) {
    float neckTransition = smoothstep(-0.30, 0.02, headLocalZ);
    float freq = mix(13.4, 7.4, neckTransition);

    vec2 sideUV  = vec2(headPos.z, headPos.y) * freq;
    vec2 crownUV = vec2(headPos.x, headPos.z) * freq;

    vec2 sideWarp  = (vec2(fbm2D(sideUV * 0.22),  fbm2D(sideUV * 0.22  + 6.1)) - 0.5) * 0.16;
    vec2 crownWarp = (vec2(fbm2D(crownUV * 0.22), fbm2D(crownUV * 0.22 + 3.7)) - 0.5) * 0.16;

    vec3 vorSide  = voronoiWorley2D(sideUV  + sideWarp,  0.78);
    vec3 vorCrown = voronoiWorley2D(crownUV + crownWarp, 0.78);

    float crownWeight = smoothstep(0.12, 0.24, headPos.y) * smoothstep(0.16, 0.04, abs(headPos.x));
    return mix(vorSide, vorCrown, crownWeight);
}

// Anatomical plastron scute layout (paired plates along a central midline suture):
// gular (front) -> humeral -> pectoral -> abdominal -> femoral -> anal (rear).
// Returns vec3(seamDistance, plateId, bridgeMask toward the marginal carapace rim).
vec3 evaluatePlastronScutes(vec3 bodyPos) {
    float x = bodyPos.x;
    float z = bodyPos.z;
    float zc = z + 0.045 * x * x;

    float dGularHumeral  = abs(zc - 0.46);
    float dHumeralPect   = abs(zc - 0.22);
    float dPectAbdominal = abs(zc + 0.06);
    float dAbdomFemoral  = abs(zc + 0.36);
    float dFemoralAnal   = abs(zc + 0.64);
    float transverseSeam = min(dGularHumeral, min(dHumeralPect, min(dPectAbdominal, min(dAbdomFemoral, dFemoralAnal))));
    // Slight organic waviness so carved sutures are not perfectly ruled lines
    transverseSeam = abs(transverseSeam + 0.006 * sin(x * 14.0 + z * 3.0));

    float midlineSeam = abs(x);
    float lateralExtent = 0.62 + 0.08 * smoothstep(-0.7, 0.3, z);
    float bridgeSeam = abs(abs(x) - lateralExtent);
    float bridgeMask = smoothstep(lateralExtent - 0.10, lateralExtent + 0.02, abs(x));
    float seamDistance = min(midlineSeam, min(transverseSeam, bridgeSeam));

    float rowId = 0.0;
    rowId += step(zc,  0.46);
    rowId += step(zc,  0.22);
    rowId += step(zc, -0.06);
    rowId += step(zc, -0.36);
    rowId += step(zc, -0.64);
    float sideId = step(0.0, x);
    float plateId = hash11(rowId * 3.17 + sideId * 7.91 + 1.4);
    return vec3(seamDistance, plateId, bridgeMask);
}

// Weathered keratin & domed-scale micro-bump (breaks up speculars photorealistically!)
float evaluateMicroBumpHeight(vec3 worldPos, vec4 hitInfo) {
    vec3 bodyPos = transformToTurtleBodySpace(worldPos);
    float matId  = hitInfo.y;

    if (matId == MAT_CARAPACE) {
        vec4 scute = evaluateCarapaceVoronoiScutes(bodyPos);
        float scuteBevel  = smoothstep(0.0, 0.032, scute.x);
        float growthRings = 0.5 + 0.5 * sin(scute.z * 36.0 + fbm2D(bodyPos.xz * 8.0) * 4.5);
        // Multi-scale weathered organic keratin & barnacle/mineral micro-pitting
        float roughGrain  = fbm3D(bodyPos * 24.0);
        float finePitting = valueNoise3D(bodyPos * 56.0) * 0.45;
        return (scuteBevel * 0.016 + growthRings * 0.0028 * scuteBevel) * uVoronoiDepth + (roughGrain * 0.0052 + finePitting * 0.0022);
    }

    if (matId == MAT_FLIPPER) {
        float leadMask;
        vec2 fuv = computeFlipperScaleUV(hitInfo.z, hitInfo.w, leadMask);
        vec3 vor = voronoiWorley2D(fuv, 0.88);
        float domedScale = pow(smoothstep(0.02, 0.22, vor.x), 0.72);
        float finePebble = valueNoise2D(fuv * 5.2) * 0.28;
        return (domedScale * 1.35 + finePebble) * mix(0.011, 0.0185, leadMask);
    }

    if (matId == MAT_SKIN) {
        vec3 headPos = transformToHeadSpace(bodyPos);
        vec3 vor = evaluateHeadNeckVoronoi(headPos, hitInfo.z);
        float beakSmooth = 1.0 - smoothstep(1.38, 1.52, headPos.z);
        float neckMask   = 1.0 - smoothstep(-0.26, -0.02, hitInfo.z);
        // Raised bevel relief: plates rise quickly out of narrow pale seams
        float bevel = pow(smoothstep(0.012, 0.085, vor.x), 0.65) * beakSmooth;
        float gentleGrain = fbm3D(headPos * 8.0) * 0.0010;
        float neckFoldBump = 0.0034 * evaluateNeckPleatWave(headPos) * neckMask * smoothstep(0.67, 0.78, headPos.z);
        return bevel * mix(0.0145, 0.0060, neckMask) + gentleGrain + neckFoldBump;
    }

    if (matId == MAT_PLASTRON) {
        vec3 scute = evaluatePlastronScutes(bodyPos);
        float seamGroove = 1.0 - smoothstep(0.0, 0.028, scute.x);
        float platePillow = smoothstep(0.012, 0.070, scute.x);
        float mottleRelief = fbm2D(bodyPos.xz * 7.5) * 0.0016;
        return platePillow * 0.0075 - seamGroove * 0.0045 + mottleRelief;
    }

    return 0.0;
}

vec3 calculateTurtleNormal(vec3 worldPos, vec4 hitInfo) {
    vec2 eps = vec2(0.0018, -0.0018);
    vec3 geomNormal = normalize(
        eps.xyy * mapTurtle(worldPos + eps.xyy).x +
        eps.yyx * mapTurtle(worldPos + eps.yyx).x +
        eps.yxy * mapTurtle(worldPos + eps.yxy).x +
        eps.xxx * mapTurtle(worldPos + eps.xxx).x
    );

    if (hitInfo.y != MAT_EYE) {
        float bumpStep = 0.0030;
        float hCenter  = evaluateMicroBumpHeight(worldPos, hitInfo);
        vec3 bumpGrad  = vec3(
            evaluateMicroBumpHeight(worldPos + vec3(bumpStep, 0.0, 0.0), hitInfo) - hCenter,
            evaluateMicroBumpHeight(worldPos + vec3(0.0, bumpStep, 0.0), hitInfo) - hCenter,
            evaluateMicroBumpHeight(worldPos + vec3(0.0, 0.0, bumpStep), hitInfo) - hCenter
        ) / bumpStep;
        bumpGrad -= geomNormal * dot(bumpGrad, geomNormal);
        // Clamp bump gradient magnitude to eliminate grazing/sub-pixel normal aliasing
        float gradLen = length(bumpGrad);
        if (gradLen > 1.25) bumpGrad *= 1.25 / gradLen;
        float bumpStrength = (hitInfo.y == MAT_SKIN) ? 0.72 : ((hitInfo.y == MAT_FLIPPER) ? 0.84 : ((hitInfo.y == MAT_PLASTRON) ? 0.70 : 0.78));
        geomNormal = normalize(geomNormal - bumpGrad * bumpStrength);
    }

    return geomNormal;
}

SurfaceMaterial computeTurtleMaterial(vec3 worldPos, vec3 normal, vec4 hitInfo) {
    vec3 bodyPos = transformToTurtleBodySpace(worldPos);
    SurfaceMaterial mat;
    mat.albedo           = vec3(0.08);
    mat.roughness        = 0.34;
    mat.clearcoatWeight  = 0.65;
    mat.clearcoatRough   = 0.12;
    mat.subsurfaceWeight = 0.16;
    mat.cavityAO         = 1.0;

    // --- 1. WEATHERED ORGANIC CARAPACE SHELL ---
    if (hitInfo.y == MAT_CARAPACE) {
        vec4 scute = evaluateCarapaceVoronoiScutes(bodyPos);
        float seamDist   = scute.x;
        float cellId     = scute.y;
        float centerDist = scute.z;
        float isMarginal = scute.w;

        vec2 shellCoord = bodyPos.xz * 3.0;
        vec2 domainWarp = vec2(
            fbm2D(shellCoord + vec2(1.7, 9.2)),
            fbm2D(shellCoord + vec2(8.3, 2.8))
        );
        float broadMottle = fbm2D(shellCoord * 2.2 + domainWarp * 2.1);
        float fineMottle  = fbm2D(shellCoord * 8.8 - domainWarp * 1.6);
        float algaePatch  = smoothstep(0.56, 0.80, fbm3D(bodyPos * 6.5 + vec3(2.1))) * smoothstep(0.15, 0.55, normal.y);

        float radialAngle = atan(bodyPos.x, bodyPos.z + 0.16);
        float sunburst    = fbm2D(vec2(radialAngle * 10.5 + cellId * 19.0, centerDist * 3.6 + domainWarp.x));
        float growthRings = 0.5 + 0.5 * sin(centerDist * 30.0 + broadMottle * 3.8);

        // Photo-faithful ancient tortoiseshell palette: slate-teal, espresso, burnt ochre, olive algae
        vec3 deepSlateTeal = vec3(0.024, 0.062, 0.048);
        vec3 mossOlive     = vec3(0.048, 0.078, 0.030);
        vec3 burntOchre    = vec3(0.56,  0.34,  0.045);
        vec3 espressoUmber = vec3(0.011, 0.008, 0.006);
        vec3 keratinSeam   = vec3(0.30,  0.29,  0.23);

        vec3 shellColor = mix(deepSlateTeal, mossOlive, smoothstep(0.26, 0.72, broadMottle));
        float amberMask = smoothstep(0.42, 0.75, sunburst * 0.72 + fineMottle * 0.42) * (0.42 + 0.58 * cellId);
        shellColor = mix(shellColor, burntOchre, amberMask * 0.90);

        float umberMask = smoothstep(0.40, 0.74, fbm2D(shellCoord * 5.4 + vec2(cellId * 7.3, 2.9))) * (0.58 + 0.42 * centerDist);
        shellColor = mix(shellColor, espressoUmber, umberMask * 0.90);
        shellColor = mix(shellColor, vec3(0.14, 0.15, 0.055), algaePatch * 0.42);
        shellColor *= 0.84 + 0.22 * growthRings;

        // Marginal lip & anterior nuchal collar ridge variation
        shellColor = mix(shellColor, mix(burntOchre * 0.48, espressoUmber, smoothstep(0.28, 0.68, fineMottle)), isMarginal * 0.42);

        // Thin carved crevice + subtle muted pale keratin seam line
        float creviceDark = 1.0 - smoothstep(0.008, 0.034, seamDist);
        float seamLine    = 1.0 - smoothstep(0.003, 0.011, seamDist);
        shellColor *= 1.0 - 0.58 * creviceDark;
        shellColor  = mix(shellColor, keratinSeam, seamLine * 0.52);

        // Realistic rough/smooth wet keratin specular breakup (no plastic sheen!)
        float roughMask = clamp(creviceDark * 0.75 + fineMottle * 0.42 + algaePatch * 0.48, 0.0, 1.0);
        mat.albedo           = shellColor * 0.68;
        mat.roughness        = mix(0.24, 0.68, roughMask);
        mat.clearcoatWeight  = mix(0.95, 0.16, roughMask);
        mat.clearcoatRough   = mix(0.085, 0.28, roughMask);
        mat.subsurfaceWeight = 0.06 + 0.10 * isMarginal;
        mat.cavityAO         = 1.0 - 0.60 * creviceDark;
        return mat;
    }

    // --- 2. FRONT & REAR FLIPPERS ---
    if (hitInfo.y == MAT_FLIPPER) {
        float leadMask;
        vec2 fuv = computeFlipperScaleUV(hitInfo.z, hitInfo.w, leadMask);
        vec3 vor = voronoiWorley2D(fuv, 0.88);

        float borderW = mix(0.038, 0.052, leadMask);
        float isScalePlate = smoothstep(borderW * 0.45, borderW * 1.45, vor.x);
        float microNoise   = fbm2D(fuv * 2.1 + vec2(vor.y * 11.0));

        vec3 charcoalPlate = vec3(0.011, 0.015, 0.018);
        vec3 olivePlate    = vec3(0.058, 0.072, 0.048);
        vec3 warmOchre     = vec3(0.17,  0.118, 0.052);
        vec3 mutedCrevice  = vec3(0.26,  0.25,  0.18);

        vec3 plateColor = mix(charcoalPlate, olivePlate, smoothstep(0.28, 0.85, vor.y * 0.55 + microNoise * 0.55));
        plateColor = mix(plateColor, warmOchre, smoothstep(0.62, 0.90, microNoise) * 0.46);
        plateColor *= 0.72 + 0.40 * smoothstep(0.46, 0.04, vor.z);

        float undersideMask = smoothstep(0.15, -0.55, normal.y);
        plateColor = mix(plateColor, vec3(0.26, 0.25, 0.18), undersideMask * 0.52);

        vec3 finalColor = mix(mutedCrevice, plateColor, isScalePlate);

        mat.albedo           = finalColor;
        mat.roughness        = mix(0.64, 0.26, isScalePlate);
        mat.clearcoatWeight  = mix(0.12, 0.78, isScalePlate);
        mat.clearcoatRough   = mix(0.20, 0.10, isScalePlate);
        // Strong SSS on thin outer flipper blades, trailing edges & flipper tips!
        float trailingEdge = 1.0 - leadMask;
        mat.subsurfaceWeight = mix(0.45, 1.25, pow(hitInfo.z, 0.75)) * mix(0.70, 1.35, trailingEdge);
        mat.cavityAO         = 0.46 + 0.54 * isScalePlate;
        return mat;
    }

    // --- 3. HEAD, CHEEKS, BEAK & LEATHERY NECK COLLAR ---
    if (hitInfo.y == MAT_SKIN) {
        vec3 headPos = transformToHeadSpace(bodyPos);
        vec3 headLocal = headPos - vec3(0.0, 0.135, 1.275);
        vec3 vor = evaluateHeadNeckVoronoi(headPos, hitInfo.z);
        float fineGrain = fbm3D(headPos * 8.5);

        float neckMask = 1.0 - smoothstep(-0.26, -0.02, hitInfo.z);
        float isScalePlate = smoothstep(0.008, 0.038, vor.x);
        float seamBand = 1.0 - smoothstep(0.0, 0.045, vor.x);

        // Regional cranial tint: prefrontal, supraocular, temporal
        float prefrontal  = smoothstep(0.02, 0.16, headLocal.z) * smoothstep(0.02, 0.10, headLocal.y);
        float supraocular = smoothstep(0.06, 0.12, abs(headLocal.x)) * smoothstep(-0.02, 0.06, headLocal.y) * smoothstep(0.16, 0.02, abs(headLocal.z - 0.06));
        float temporal    = smoothstep(0.08, 0.15, abs(headLocal.x)) * smoothstep(0.08, -0.08, headLocal.z);

        vec3 charcoalPlate = mix(vec3(0.016, 0.022, 0.018), vec3(0.090, 0.094, 0.060), neckMask);
        vec3 olivePlate    = mix(vec3(0.078, 0.096, 0.055), vec3(0.250, 0.220, 0.145), neckMask);
        vec3 paleSeam      = mix(vec3(0.58, 0.55, 0.40), vec3(0.56, 0.52, 0.38), neckMask);

        vec3 plateColor = mix(charcoalPlate, olivePlate, smoothstep(0.18, 0.82, vor.y * 0.62 + fineGrain * 0.40));
        plateColor = mix(plateColor, plateColor * vec3(1.08, 1.04, 0.86), prefrontal * 0.45);
        plateColor = mix(plateColor, plateColor * vec3(0.86, 0.92, 0.78), supraocular * 0.40);
        plateColor = mix(plateColor, plateColor * vec3(0.92, 0.88, 0.74), temporal * 0.35);
        plateColor *= 0.80 + 0.28 * smoothstep(0.42, 0.05, vor.z);

        float pleatWave  = evaluateNeckPleatWave(headPos);
        float foldCrease = smoothstep(0.18, -0.72, pleatWave) * neckMask * smoothstep(0.67, 0.76, headPos.z);
        vec3 scalyColor  = mix(paleSeam, plateColor, isScalePlate);
        scalyColor      *= 1.0 - 0.34 * foldCrease;

        // Cheek scales soften into the throat and neck pleats
        float cheekToThroat = smoothstep(0.06, -0.04, headLocal.y) * smoothstep(-0.16, 0.10, headLocal.z) * (1.0 - neckMask);
        scalyColor = mix(scalyColor, mix(scalyColor, vec3(0.40, 0.37, 0.28), 0.35), cheekToThroat);

        float beakHornMask = smoothstep(1.38, 1.51, headPos.z) * smoothstep(0.22, 0.06, headPos.y);
        float throatMask   = smoothstep(0.11, -0.01, headPos.y) * smoothstep(0.65, 1.42, headPos.z);
        vec3 hornColor     = mix(vec3(0.30, 0.28, 0.20), vec3(0.48, 0.44, 0.32), fineGrain);

        // Defined upper/lower horny beak seam
        float mouthLineY = -0.052 + 0.020 * smoothstep(0.08, 0.26, headLocal.z);
        float beakSeam = (1.0 - smoothstep(0.004, 0.016, abs(headLocal.y - mouthLineY)))
                       * smoothstep(0.02, 0.12, headLocal.z)
                       * smoothstep(0.30, 0.16, abs(headLocal.x));
        hornColor *= 1.0 - 0.55 * beakSeam;

        // Subtle nostril pits
        vec3 nostrilPos = vec3(abs(headLocal.x) - 0.038, headLocal.y + 0.037, headLocal.z - 0.264);
        float nostrilPit = 1.0 - smoothstep(0.006, 0.020, length(nostrilPos));
        hornColor *= 1.0 - 0.62 * nostrilPit;

        // Dark eyelid crease around the glossy eye
        vec3 eyeCenterMat = vec3(0.129 * uEyeSpacing, 0.032 + uEyeForward * 0.055, 0.085 + uEyeForward * 0.110) * max(uHeadSize, 0.20);
        vec3 eyeOffset = vec3(abs(headLocal.x) - eyeCenterMat.x, headLocal.y - eyeCenterMat.y, headLocal.z - eyeCenterMat.z);
        float eyeRing = length(eyeOffset / vec3(0.062, 0.050, 0.066));
        float lidCrease = smoothstep(1.35, 1.02, eyeRing) * smoothstep(0.72, 0.98, eyeRing);
        scalyColor *= 1.0 - 0.64 * lidCrease;
        // Sculpted brow ridge: a soft shadow tucked under the supraocular shelf
        float browShelf = smoothstep(0.055, 0.090, headLocal.y) * smoothstep(0.125, 0.085, headLocal.y)
                        * smoothstep(0.055, 0.095, abs(headLocal.x)) * smoothstep(0.18, 0.04, abs(headLocal.z - 0.055));
        scalyColor *= 1.0 - 0.28 * browShelf;

        vec3 finalColor = mix(scalyColor, hornColor, clamp(beakHornMask * 0.86 + throatMask * 0.42, 0.0, 0.88));
        finalColor *= 1.0 - 0.35 * beakSeam;

        mat.albedo           = finalColor;
        float baseRough      = mix(0.56, 0.24, isScalePlate * (1.0 - beakHornMask * 0.4));
        mat.roughness        = mix(baseRough, max(baseRough, 0.46), neckMask);
        mat.clearcoatWeight  = mix(mix(0.16, 0.80, isScalePlate), 0.30, neckMask);
        mat.clearcoatRough   = mix(0.10, 0.20, neckMask);
        mat.subsurfaceWeight = 0.48 + 0.42 * neckMask;
        mat.cavityAO         = mix(0.50 + 0.50 * isScalePlate, 1.0, beakHornMask * 0.7) * (1.0 - 0.36 * foldCrease) * (1.0 - 0.30 * lidCrease) * (1.0 - 0.25 * seamBand * (1.0 - beakHornMask));
        return mat;
    }

    // --- 4. PLASTRON (paired gular/humeral/pectoral/abdominal/femoral/anal scutes) ---
    if (hitInfo.y == MAT_PLASTRON) {
        vec3 scute = evaluatePlastronScutes(bodyPos);
        float seamDist = scute.x;
        float plateId  = scute.y;
        float bridge   = scute.z;
        float seamMask = 1.0 - smoothstep(0.004, 0.026, seamDist);
        float plateInterior = smoothstep(0.010, 0.055, seamDist);

        float broadMottle = fbm2D(bodyPos.xz * 3.6 + vec2(plateId * 2.4, 1.7));
        float fineMottle  = fbm2D(bodyPos.xz * 11.0 - vec2(2.2, plateId));
        float oliveFleck  = smoothstep(0.58, 0.82, fbm2D(bodyPos.xz * 6.4 + 4.1));

        vec3 creamIvory = vec3(0.78, 0.70, 0.48);
        vec3 paleOchre  = vec3(0.66, 0.52, 0.28);
        vec3 oliveBrown = vec3(0.28, 0.26, 0.16);
        vec3 seamColor  = vec3(0.22, 0.20, 0.14);

        vec3 bellyColor = mix(creamIvory, paleOchre, smoothstep(0.28, 0.74, broadMottle));
        bellyColor = mix(bellyColor, oliveBrown, oliveFleck * 0.38);
        bellyColor *= 0.92 + 0.12 * plateId;
        bellyColor *= 0.94 + 0.08 * fineMottle;
        bellyColor = mix(bellyColor, vec3(0.30, 0.27, 0.16), bridge * 0.55);
        bellyColor = mix(bellyColor, seamColor, seamMask * 0.72);

        mat.albedo           = bellyColor;
        mat.roughness        = mix(0.46, 0.34, plateInterior);
        mat.clearcoatWeight  = mix(0.28, 0.55, plateInterior);
        mat.clearcoatRough   = 0.15;
        mat.subsurfaceWeight = 0.16;
        mat.cavityAO         = mix(0.42, 1.0, plateInterior) * (1.0 - 0.18 * bridge);
        return mat;
    }

    // --- 5. GLOSSY OBSIDIAN EYES ---
    float irisRadius = length(vec2(hitInfo.z, hitInfo.w));
    vec3 eyeColor = mix(vec3(0.002, 0.003, 0.005), vec3(0.022, 0.016, 0.010), smoothstep(0.024, 0.044, irisRadius));
    mat.albedo           = eyeColor;
    mat.roughness        = 0.03;
    mat.clearcoatWeight  = 2.80;
    mat.clearcoatRough   = 0.022;
    mat.subsurfaceWeight = 0.0;
    mat.cavityAO         = 1.0;
    return mat;
}

// ============================================================================
// 9. RAYMARCHING, SOFT SHADOWS, AO & 5-STEP VOLUMETRIC SDF SUBSURFACE SCATTERING
// ============================================================================

vec2 intersectBoundingSphere(vec3 rayOrigin, vec3 rayDir, vec3 center, float radius) {
    vec3 toOrigin = rayOrigin - center;
    float b = dot(toOrigin, rayDir);
    float c = dot(toOrigin, toOrigin) - radius * radius;
    float disc = b * b - c;
    if (disc < 0.0) return vec2(-1.0);
    float root = sqrt(disc);
    return vec2(-b - root, -b + root);
}

vec4 raymarchTurtle(vec3 rayOrigin, vec3 rayDir, out float hitDist) {
    hitDist = -1.0;
    vec2 bounds = intersectBoundingSphere(rayOrigin, rayDir, vec3(0.0, 0.02, 0.12), 3.70);
    if (bounds.y < 0.0) return vec4(-1.0);

    float t = max(0.02, bounds.x);
    float tMax = bounds.y;
    int maxSteps = (uQuality == 0) ? 72 : ((uQuality == 1) ? 104 : 132);

    vec4 hitResult = vec4(-1.0);
    for (int i = 0; i < 132; i++) {
        if (i >= maxSteps || t > tMax) break;
        vec4 h = mapTurtle(rayOrigin + rayDir * t);
        if (h.x < 0.0011 * (1.0 + 0.20 * t)) {
            hitResult = h;
            hitDist = t;
            break;
        }
        t += h.x;
    }
    return hitResult;
}

// Silky-smooth soft SDF penumbra shadow cast by the turtle
float calculateTurtleSoftShadow(vec3 origin, vec3 lightDir, float minT, float maxT, float softness) {
    vec2 bs = intersectBoundingSphere(origin, lightDir, vec3(0.0, 0.02, 0.12), 2.95);
    if (bs.y < minT || bs.x > maxT) return 1.0;

    float t = max(minT, bs.x);
    float tEnd = min(maxT, bs.y);
    float shadow = 1.0;
    int maxSteps = (uQuality == 0) ? 28 : 44;

    for (int i = 0; i < 44; i++) {
        if (i >= maxSteps || t > tEnd) break;
        float dist = mapTurtle(origin + lightDir * t).x;
        if (dist < 0.001) return 0.0;
        shadow = min(shadow, softness * dist / max(0.04, t));
        t += clamp(dist * 0.85, 0.018, 0.14);
    }
    shadow = clamp(shadow, 0.0, 1.0);
    return shadow * shadow * (3.0 - 2.0 * shadow);
}

// Macro 6-step exponential SDF Ambient Occlusion:
// Deepens contact cavities under the anterior neck-to-shell collar ridge,
// flipper shoulder sockets, eyelid creases, nostril pits, mouth seam & plastron junction.
float calculateMacroAmbientOcclusion(vec3 pos, vec3 normal) {
    float occ = 0.0;
    float weight = 1.0;
    for (int i = 0; i < 6; i++) {
        float stepH = 0.010 + 0.145 * pow(float(i) / 5.0, 1.35);
        float fieldD = mapTurtle(pos + stepH * normal).x;
        occ += max(0.0, stepH - fieldD) * weight;
        weight *= 0.74;
    }
    return clamp(1.0 - 3.35 * occ, 0.05, 1.0);
}

// Micro Procedural Cavity AO Map (100% Pure Math):
// Derived analytically from Voronoi scute seams, growth-ring troughs, scale valleys & neck folds.
float evaluateMicroCavityAO(vec3 worldPos, vec4 hitInfo) {
    vec3 bodyPos = transformToTurtleBodySpace(worldPos);
    if (hitInfo.y == MAT_CARAPACE) {
        vec4 scute = evaluateCarapaceVoronoiScutes(bodyPos);
        float seamCavity  = smoothstep(0.004, 0.036, scute.x);
        float ringTrough  = 0.86 + 0.14 * (0.5 + 0.5 * sin(scute.z * 36.0 + fbm2D(bodyPos.xz * 8.0) * 4.5));
        float pitCavity   = 0.84 + 0.16 * fbm3D(bodyPos * 24.0);
        float seamAO = mix(1.0, 0.36 + 0.64 * seamCavity, clamp(uVoronoiDepth, 0.0, 1.8));
        return clamp(seamAO * ringTrough * pitCavity, 0.18, 1.0);
    }
    if (hitInfo.y == MAT_FLIPPER) {
        float leadMask;
        vec2 fuv = computeFlipperScaleUV(hitInfo.z, hitInfo.w, leadMask);
        vec3 vor = voronoiWorley2D(fuv, 0.88);
        float valleyAO = smoothstep(0.015, 0.11, vor.x);
        return clamp(0.38 + 0.62 * valleyAO, 0.25, 1.0);
    }
    if (hitInfo.y == MAT_SKIN) {
        vec3 headPos = transformToHeadSpace(bodyPos);
        vec3 vor = evaluateHeadNeckVoronoi(headPos, hitInfo.z);
        float beakSmooth  = 1.0 - smoothstep(1.38, 1.52, headPos.z);
        float scaleValley = mix(1.0, 0.52 + 0.48 * smoothstep(0.025, 0.11, vor.x), beakSmooth);
        float neckMask    = 1.0 - smoothstep(-0.26, -0.02, hitInfo.z);
        float foldValley  = 1.0 - 0.42 * smoothstep(0.20, -0.70, evaluateNeckPleatWave(headPos)) * neckMask * smoothstep(0.67, 0.76, headPos.z);
        return clamp(scaleValley * foldValley, 0.26, 1.0);
    }
    if (hitInfo.y == MAT_PLASTRON) {
        vec3 scute = evaluatePlastronScutes(bodyPos);
        float seamCavity = smoothstep(0.003, 0.030, scute.x);
        float bridgeCavity = 1.0 - 0.22 * scute.z;
        return clamp((0.38 + 0.62 * seamCavity) * bridgeCavity, 0.22, 1.0);
    }
    return 1.0;
}

// Seabed terrain crevice AO (darkens rocky reef crevices & sand ripple troughs)
float evaluateSeabedCavityAO(vec2 xz, float centerH, float rockMask) {
    float r = 0.26;
    float avgNeighborH = 0.25 * (
        evaluateSeabedHeight(xz + vec2( r, 0.0)) +
        evaluateSeabedHeight(xz + vec2(-r, 0.0)) +
        evaluateSeabedHeight(xz + vec2(0.0,  r)) +
        evaluateSeabedHeight(xz + vec2(0.0, -r))
    );
    // Concave pockets where neighbors are higher than center get darkened!
    float concavity = clamp((avgNeighborH - centerH) * mix(4.0, 7.5, rockMask), 0.0, 0.75);
    return clamp(1.0 - concavity, 0.30, 1.0);
}

// Lagarde physically based Specular Occlusion so crevices never falsely glint in shadow
float computeSpecularOcclusion(float nDotV, float combinedAO, float roughness) {
    return clamp(pow(nDotV + combinedAO, exp2(-16.0 * roughness - 1.0)) - 1.0 + combinedAO, 0.0, 1.0);
}

// True 5-step volumetric SDF optical-thickness Subsurface Scattering (SSS)
// Probes progressive depths through the turtle's SDF along sun & backscatter paths
// so thin flipper blades, trailing edges, neck folds, and jaw edges glow organically!
vec3 evaluateVolumetricSSS(vec3 hitPos, vec3 normal, vec3 viewDir, vec3 sunDir, float sssWeight) {
    if (sssWeight <= 0.01) return vec3(0.0);

    vec3 transmitDir = normalize(sunDir + normal * 0.24);
    vec3 backDir     = normalize(-viewDir + sunDir * 0.48);

    // Multi-step SDF thickness probing: thin flipper blades & neck folds exit the SDF quickly!
    float translucency = 0.0;
    float totalWeight  = 0.0;
    for (int i = 1; i <= 5; i++) {
        float fi = float(i);
        float stepDist = 0.032 * fi * fi * 0.45;
        float w = 1.0 / fi;
        float dSun  = mapTurtle(hitPos + transmitDir * stepDist).x;
        float dBack = mapTurtle(hitPos + backDir     * stepDist).x;
        // High transmittance when the probe breaks out of thin tissue (d > -0.02)
        float thinSun  = smoothstep(-stepDist * 0.55, stepDist * 0.55, dSun);
        float thinBack = smoothstep(-stepDist * 0.55, stepDist * 0.55, dBack);
        translucency += (thinSun * 0.65 + thinBack * 0.35) * w;
        totalWeight  += w;
    }
    translucency = pow(clamp(translucency / totalWeight, 0.0, 1.0), 1.35);

    // Wrap lighting + backlit view transmission + grazing thin-edge Fresnel glow
    float wrapSun     = clamp((dot(normal, sunDir) + 0.65) / 1.65, 0.0, 1.0);
    float backScatter = pow(clamp(dot(viewDir, -sunDir + normal * 0.35), 0.0, 1.0), 2.0);
    float edgeFresnel = pow(clamp(1.0 - max(dot(normal, viewDir), 0.0), 0.0, 1.0), 2.2);

    // Luminous underwater biological skin SSS: warm amber-gold core shifting to glowing sea-teal at thin tips
    vec3 warmAmber = vec3(0.95, 0.56, 0.12);
    vec3 cyanTeal  = vec3(0.16, 0.84, 0.74);
    vec3 sssTint   = mix(warmAmber, cyanTeal, clamp(edgeFresnel * 0.52, 0.0, 0.72));

    float scatterAmp = (0.42 * wrapSun + 1.25 * backScatter + 0.90 * edgeFresnel);
    return sssTint * translucency * scatterAmp * sssWeight * 0.62;
}

// ============================================================================
// 10. DUAL-LOBE WET PBR SPECULAR + CLEARCOAT + SNELL'S WINDOW REFLECTION
// ============================================================================

float distributionGGX(float nDotH, float roughness) {
    float a  = roughness * roughness;
    float a2 = a * a;
    float denom = (nDotH * nDotH) * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 0.0001);
}

float fresnelSchlick(float cosTheta, float f0) {
    return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evaluateWetSpecularAndClearcoat(
    vec3 normal,
    vec3 viewDir,
    vec3 sunDir,
    vec3 sunColor,
    vec3 causticRGB,
    float shadow,
    float ao,
    SurfaceMaterial mat
) {
    vec3 halfVec = normalize(sunDir + viewDir);
    float nDotL  = clamp(dot(normal, sunDir), 0.0, 1.0);
    float nDotV  = clamp(dot(normal, viewDir), 0.001, 1.0);
    float nDotH  = clamp(dot(normal, halfVec), 0.0, 1.0);
    float vDotH  = clamp(dot(viewDir, halfVec), 0.0, 1.0);

    float dBase = distributionGGX(nDotH, mat.roughness);
    float fBase = fresnelSchlick(vDotH, 0.045);
    vec3 baseSpec = (dBase * fBase * 0.30) * sunColor * nDotL * (0.20 + 0.80 * shadow);

    float dCoat = distributionGGX(nDotH, mat.clearcoatRough);
    float fCoat = fresnelSchlick(vDotH, 0.055);
    vec3 glintColor = sunColor * (0.85 + 0.65 * causticRGB);
    vec3 coatSpec = (dCoat * fCoat * 0.40) * mat.clearcoatWeight * glintColor * (0.18 + 0.82 * nDotL) * (0.20 + 0.80 * shadow);

    vec3 reflDir = reflect(-viewDir, normal);
    float snellWindow = smoothstep(0.15, 0.88, reflDir.y);
    float rippleGlint = 0.72 + 0.28 * valueNoise2D(reflDir.xz * 6.5 + vec2(uTime * 0.35, -uTime * 0.22));
    float envFresnel  = fresnelSchlick(nDotV, 0.045);
    vec3 skyReflCol   = mix(vec3(0.02, 0.14, 0.28), vec3(0.42, 0.90, 1.02) * rippleGlint, snellWindow);
    vec3 envSpec      = skyReflCol * envFresnel * mat.clearcoatWeight * (1.0 - mat.roughness * 0.55) * 0.90;

    float specOcc = computeSpecularOcclusion(nDotV, ao, mat.roughness);
    return (baseSpec + coatSpec + envSpec) * specOcc;
}

// ============================================================================
// 11. JITTERED 3D VOLUMETRIC GOD-RAY RAYMARCHING, RISING BUBBLES & MARINE SNOW
// ============================================================================

float phaseHenyeyGreenstein(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.001), 1.5));
}

// Deep ocean background gradient
vec3 evaluateOceanBackground(vec3 rayDir, vec3 sunDir) {
    float verticalFactor = clamp(rayDir.y * 0.5 + 0.5, 0.0, 1.0);
    // Slightly deeper sapphire contrast so bright turquoise-white volumetric god rays slice cleanly!
    vec3 abyssNavy   = vec3(0.002, 0.015, 0.048);
    vec3 midSapphire = vec3(0.004, 0.058, 0.150);
    vec3 surfaceCyan = vec3(0.020, 0.220, 0.365);

    vec3 waterCol = mix(abyssNavy, midSapphire, smoothstep(0.08, 0.58, verticalFactor));
    waterCol      = mix(waterCol, surfaceCyan, smoothstep(0.56, 0.98, verticalFactor));

    float sunAlign = max(dot(rayDir, sunDir), 0.0);
    waterCol += vec3(0.06, 0.28, 0.42) * pow(sunAlign, 4.5)  * 0.45;
    waterCol += vec3(0.28, 0.72, 0.86) * pow(sunAlign, 18.0) * 0.48;
    return waterCol;
}

// Silky-smooth 3D volumetric underwater light-shaft raymarching!
// Uses low-frequency coherent diagonal shafts + subtle interleaved gradient jitter (zero salt-and-pepper grain!).
vec3 evaluateVolumetricGodRays(vec3 rayOrigin, vec3 rayDir, vec3 sunDir, float maxDist, vec2 fragCoord) {
    float marchLimit = min(maxDist, 16.5);
    int numSteps = (uQuality == 0) ? 14 : ((uQuality == 1) ? 18 : 22);
    float stepSize = marchLimit / float(numSteps);

    // Smooth Interleaved Gradient Noise (eliminates both banding AND salt-and-pepper grain!)
    float ign = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
    float t = stepSize * (0.35 + 0.50 * ign) + 0.45;

    // Diagonal sun-curtain basis tilted to slice cleanly from upper-left to lower-right
    vec3 beamAxis  = normalize(vec3(-0.42, 0.84, 0.34));
    vec3 beamRight = normalize(cross(vec3(0.0, 0.0, 1.0), beamAxis));
    vec3 beamFwd   = cross(beamAxis, beamRight);
    float travelZ  = getSwimTravelZ();

    float phase = 0.60 + 1.45 * phaseHenyeyGreenstein(dot(rayDir, sunDir), 0.50);
    float accum = 0.0;

    for (int i = 0; i < 22; i++) {
        if (i >= numSteps || t >= marchLimit) break;
        vec3 sp = rayOrigin + rayDir * t;

        // World-space coherent coordinates for drifting surface-wave light curtains
        vec3 wsp = sp + vec3(0.0, 0.0, travelZ * 0.30);
        // Smooth, well-resolved diagonal bands (no aliasing frequencies!)
        float across = dot(wsp, beamRight);
        float along  = dot(wsp, beamFwd);

        float waveA = 0.5 + 0.5 * sin(across * 1.45 + 0.55 * sin(along * 0.22 + uTime * 0.24) + uTime * 0.32);
        float waveB = 0.5 + 0.5 * sin(across * 2.35 - 0.45 * cos(along * 0.18 - uTime * 0.19) - uTime * 0.26);
        float drift = valueNoise2D(vec2(across * 0.65 + uTime * 0.08, along * 0.10));

        // Clean soft-edged diagonal shafts with dark sapphire gaps between beams
        float rawShaft = waveA * 0.50 + waveB * 0.32 + drift * 0.24;
        float shaft = pow(smoothstep(0.42, 0.94, rawShaft), 2.1);

        // Fast 3D occlusion check against the turtle's bounding sphere + SDF
        float occ = 1.0;
        vec2 bs = intersectBoundingSphere(sp, sunDir, vec3(0.0, 0.02, 0.12), 2.55);
        if (bs.y > 0.05) {
            float probeT = max(0.15, bs.x + 0.35);
            float dProbe = mapTurtle(sp + sunDir * probeT).x;
            occ = smoothstep(0.0, 0.32, dProbe);
        }

        // Near-fade preserves crisp turtle contrast; heightFade concentrates glow from the sunlit upper surface
        float nearFade   = smoothstep(0.65, 2.85, t);
        float heightFade = smoothstep(-2.3, 2.4, sp.y);
        float distFade   = exp(-t * 0.105);
        accum += shaft * occ * nearFade * heightFade * distFade * stepSize;
        t += stepSize;
    }

    vec3 beamColor = vec3(0.32, 0.88, 0.98);
    return beamColor * accum * phase * 0.46;
}

// Sparse occasional rising 3D procedural air bubbles (analytical ray-sphere pass!)
vec3 compositeRisingBubbles(
    vec3 baseColor,
    vec3 rayOrigin,
    vec3 rayDir,
    vec3 sunDir,
    float maxDepth
) {
    vec3 col = baseColor;
    float travelZ = getSwimTravelZ();

    // 9 occasional, naturally spaced rising bubbles drifting up from near the turtle
    for (int i = 0; i < 9; i++) {
        float fi = float(i);
        float seedA = hash11(fi * 3.17 + 1.13);
        float seedB = hash11(fi * 7.41 + 2.71);
        float seedC = hash11(fi * 11.23 + 0.59);

        // Smooth cyclical vertical rise over a 9–14s lifespan so bubbles appear occasionally
        float cycleDur = 8.5 + seedA * 5.5;
        float life = fract((uTime * (0.65 + 0.35 * uSwimSpeed) + seedB * cycleDur) / cycleDur);

        // Spawn near the turtle's beak, neck collar, and sweeping flippers, then trail slightly aft
        float spawnX = (seedC - 0.5) * 2.1;
        float spawnZ = mix(1.35, -0.35, seedA);
        float wobbleX = sin(uTime * (1.8 + seedA) + fi * 2.3) * (0.04 + 0.06 * life);
        float wobbleZ = cos(uTime * (1.5 + seedB) + fi * 1.9) * (0.04 + 0.05 * life);

        vec3 bubbleCenter = vec3(
            spawnX + wobbleX,
            -0.35 + life * 3.25,
            spawnZ - life * 1.25 + wobbleZ
        );
        float radius = (0.015 + 0.032 * pow(seedB, 1.8)) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.88, life);
        if (radius < 0.004) continue;

        // Organic oblate air-bubble squish-wobble oscillation (real underwater bubbles deform as they rise!)
        float squishOsc = 0.15 * sin(uTime * (4.4 + seedA * 3.6) + fi * 2.7);
        vec3 bScale = vec3(1.13 + squishOsc, 0.82 - squishOsc * 0.82, 1.10 - squishOsc * 0.35);
        vec3 invScale = 1.0 / bScale;
        vec3 localRo  = (rayOrigin - bubbleCenter) * invScale;
        vec3 localRd  = rayDir * invScale;
        float rdLen   = length(localRd);
        vec3 localRdN = localRd / rdLen;

        vec2 hitLocal = intersectBoundingSphere(localRo, localRdN, vec3(0.0), radius);
        float hitT = hitLocal.x / rdLen;
        if (hitLocal.x > 0.0 && hitT > 0.05 && hitT < maxDepth) {
            vec3 bPos = rayOrigin + rayDir * hitT;
            vec3 bNor = normalize((bPos - bubbleCenter) * invScale * invScale);
            vec3 viewDir = -rayDir;

            float nDotV   = clamp(dot(bNor, viewDir), 0.0, 1.0);
            float fresnel = pow(1.0 - nDotV, 2.8);
            vec3 halfVec  = normalize(sunDir + viewDir);
            float spec1   = pow(clamp(dot(bNor, halfVec), 0.0, 1.0), 140.0);
            float spec2   = pow(clamp(dot(bNor, normalize(vec3(-0.4, 0.7, 0.5) + viewDir)), 0.0, 1.0), 60.0);

            // Glassy air-in-water bubble: subtle refracted core brightening + crisp cyan-white rim + pinpoint glint
            vec3 refractedCore = col * 1.18 + vec3(0.04, 0.16, 0.22) * (1.0 - nDotV);
            vec3 bubbleCol = mix(refractedCore, vec3(0.68, 0.96, 1.00), fresnel * 0.82);
            bubbleCol += vec3(1.20, 1.30, 1.25) * (spec1 * 2.4 + spec2 * 0.65);

            // Soft anti-aliased edge blend
            float edgeAA = smoothstep(0.0, 0.22, nDotV);
            col = mix(col, bubbleCol, clamp(edgeAA * 0.92 + fresnel * 0.35, 0.0, 1.0));
        }
    }
    return col;
}

// Multi-layer 3D drifting marine snow bokeh (coherent with forward swimming!)
vec3 evaluateMarineSnow(vec3 rayOrigin, vec3 rayDir, float maxDepth) {
    vec3 snowAccum = vec3(0.0);
    float travelZ = getSwimTravelZ();
    for (int layer = 0; layer < 4; layer++) {
        float fl = float(layer);
        float sliceDepth = 1.6 + fl * 2.1;
        if (sliceDepth > maxDepth) continue;

        vec3 samplePos = rayOrigin + rayDir * sliceDepth;
        samplePos += vec3(sin(uTime * 0.13 + fl * 1.7) * 0.22, uTime * (0.035 + fl * 0.012), travelZ * 0.65);

        float cellScale = 2.4 + fl * 0.95;
        vec3 cellIdx  = floor(samplePos * cellScale);
        vec3 cellFrac = fract(samplePos * cellScale);
        vec3 randSeed = hash33(cellIdx + fl * 19.7);

        if (randSeed.x > 0.72) {
            vec3 particlePos = 0.18 + 0.64 * randSeed;
            float dist = length(cellFrac - particlePos);
            float radius = (layer == 0 ? 0.034 : 0.019) + 0.016 * randSeed.y;
            float bokeh = smoothstep(radius, radius * 0.15, dist);
            float fade = exp(-sliceDepth * 0.18) * (0.35 + 0.65 * smoothstep(-1.8, 2.5, samplePos.y));
            snowAccum += vec3(0.50, 0.88, 0.98) * bokeh * fade * (layer == 0 ? 0.20 : 0.24);
        }
    }
    return snowAccum;
}

// ============================================================================
// 12. CAMERA, TONEMAPPING & MAIN CINEMATIC RENDER PIPELINE
// ============================================================================

vec3 tonemapACES(vec3 hdrColor) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((hdrColor * (a * hdrColor + b)) / (hdrColor * (c * hdrColor + d) + e), 0.0, 1.0);
}

mat3 buildCameraMatrix(vec3 camPos, vec3 camTarget) {
    vec3 forward = normalize(camTarget - camPos);
    vec3 worldUp = vec3(0.0, 1.0, 0.0);
    vec3 right   = normalize(cross(forward, worldUp));
    vec3 up      = cross(right, forward);
    return mat3(right, up, forward);
}

void main() {
    vec2 fragCoord = vUv * uResolution;
    vec2 screenPos = (2.0 * fragCoord - uResolution) / min(uResolution.x, uResolution.y);

    mat3 camMatrix = buildCameraMatrix(uCamPos, uCamTarget);
    float focalLen = 1.0 / tan(radians(uCamFov) * 0.5);
    vec3 rayDir    = camMatrix * normalize(vec3(screenPos, focalLen));

    vec3 sunDir   = normalize(vec3(-0.24, 0.89, 0.39));
    vec3 sunColor = vec3(1.25, 1.28, 1.12);

    vec3 oceanBg = evaluateOceanBackground(rayDir, sunDir);
    vec3 color   = oceanBg;

    // 1. Raymarch the sea turtle
    float turtleDist = -1.0;
    vec4 turtleHit   = raymarchTurtle(uCamPos, rayDir, turtleDist);

    // 2. Raymarch the detailed multi-octave FBM terrain seabed
    float maxSandT = (turtleDist > 0.0) ? turtleDist : 28.0;
    float sandDist = raymarchSeabed(uCamPos, rayDir, maxSandT);

    float finalHitDist = 28.0;

    if (turtleHit.y > 0.0 && turtleDist > 0.0 && (sandDist < 0.0 || turtleDist < sandDist)) {
        // ==================== SHADE SEA TURTLE ====================
        finalHitDist = turtleDist;
        vec3 hitPos  = uCamPos + rayDir * turtleDist;
        vec3 normal  = calculateTurtleNormal(hitPos, turtleHit);
        vec3 viewDir = -rayDir;

        SurfaceMaterial mat = computeTurtleMaterial(hitPos, normal, turtleHit);

        float macroAO = calculateMacroAmbientOcclusion(hitPos, normal);
        float microAO = evaluateMicroCavityAO(hitPos, turtleHit);
        float ao      = clamp(macroAO * microAO * (0.45 + 0.55 * mat.cavityAO), 0.04, 1.0);
        float shadow = calculateTurtleSoftShadow(hitPos + normal * 0.012, sunDir, 0.03, 3.2, 11.0);

        vec3 causticsRGB  = evaluateUnderwaterCausticsRGB(hitPos, sunDir);
        float causticMask = pow(clamp(dot(normal, sunDir) * 0.72 + normal.y * 0.28, 0.0, 1.0), 1.15);

        // 1. Directional underwater sunlight
        float sunDiffuse = clamp(dot(normal, sunDir), 0.0, 1.0);
        vec3 totalLight  = sunDiffuse * shadow * sunColor * 1.65;

        // 2. Vivid animated caustics projected across shell, head & flippers
        totalLight += causticsRGB * causticMask * (0.20 + 0.80 * shadow) * 1.95;

        // 3. Hemisphere water ambient
        float skyFactor = clamp(0.5 + 0.5 * normal.y, 0.0, 1.0);
        vec3 ambientCol = mix(vec3(0.008, 0.055, 0.13), vec3(0.08, 0.32, 0.48), skyFactor);
        totalLight += ambientCol * (0.22 + 0.78 * ao) * 0.50;

        // 4. Warm sunlit turquoise-sand upward bounce light from the FBM seabed below
        float downFactor = clamp(0.5 - 0.5 * normal.y, 0.0, 1.0);
        vec3 sandBounce  = vec3(0.14, 0.36, 0.38) * (0.75 + 0.35 * causticsRGB.g);
        // Warm sand bounce keeps the cream plastron readable from low angles
        // instead of letting cyan water fill wash the belly mint-blue.
        if (turtleHit.y == MAT_PLASTRON) {
            sandBounce = vec3(0.72, 0.60, 0.36) * (0.80 + 0.30 * causticsRGB.r);
        }
        totalLight += sandBounce * downFactor * ao * 1.18;

        // 5. True 5-step Volumetric SDF Subsurface Scattering (SSS)
        // Transmitted biological radiance passes through thin flipper edges & neck folds directly!
        vec3 sssLight = evaluateVolumetricSSS(hitPos, normal, viewDir, sunDir, mat.subsurfaceWeight);
        vec3 sssRadiance = sssLight * (0.38 + 0.62 * shadow + 0.30 * causticsRGB.g) * (0.42 + 0.58 * ao);

        vec3 wetCausticGlint = causticsRGB * causticMask * (0.20 + 0.80 * shadow) * (0.16 + 0.22 * mat.clearcoatWeight) * ao;
        vec3 surfaceColor = mat.albedo * totalLight + sssRadiance * (0.48 + 1.20 * mat.albedo) + wetCausticGlint;

        // 6. Dual-lobe wet PBR specular + clearcoat + Snell's window reflection
        surfaceColor += evaluateWetSpecularAndClearcoat(
            normal, viewDir, sunDir, sunColor, causticsRGB, shadow, ao, mat
        );

        // Dual glossy cornea catchlights on the obsidian eyes
        if (turtleHit.y == MAT_EYE) {
            vec3 catchDirA = normalize(vec3(0.32, 0.80, 0.50));
            vec3 catchDirB = normalize(vec3(-0.45, 0.65, 0.60));
            float cA = pow(clamp(dot(normal, normalize(catchDirA + viewDir)), 0.0, 1.0), 220.0);
            float cB = pow(clamp(dot(normal, normalize(catchDirB + viewDir)), 0.0, 1.0), 90.0);
            surfaceColor += vec3(0.98, 1.00, 1.00) * (cA * 4.4 + cB * 1.15);
        }

        // Cool cyan underwater silhouette Fresnel rim
        float rimFresnel = pow(clamp(1.0 - max(dot(normal, viewDir), 0.0), 0.0, 1.0), 3.4);
        vec3 rimTint = (turtleHit.y == MAT_PLASTRON) ? vec3(0.42, 0.46, 0.34) : vec3(0.14, 0.56, 0.76);
        surfaceColor += rimTint * rimFresnel * (0.24 + 0.54 * skyFactor) * ao;

        // 7. Beer-Lambert underwater depth absorption
        vec3 absorption = exp(-max(turtleDist - 3.4, 0.0) * vec3(0.11, 0.048, 0.024));
        color = mix(oceanBg, surfaceColor, absorption);

    } else if (sandDist > 0.0) {
        // ==================== SHADE MULTI-OCTAVE FBM SEABED TERRAIN ====================
        finalHitDist = sandDist;
        vec3 sandPos = uCamPos + rayDir * sandDist;
        vec2 bedData = evaluateSeabedData(sandPos.xz);
        float rockMask = bedData.y;
        vec3 sandNor = calculateSeabedNormal(sandPos, sandDist, rockMask);
        vec3 viewDir = -rayDir;

        // Blend coral-sand channels with stratified mossy reef-limestone outcrops!
        vec2 wXZ = sandPos.xz + vec2(0.0, getSwimTravelZ());
        float sandVar   = fbm2D(wXZ * 0.75);
        float sandGrain = valueNoise2D(wXZ * 20.0);
        float slopeRock = smoothstep(0.84, 0.62, sandNor.y);
        float finalRock = clamp(rockMask * 0.85 + slopeRock * 0.75, 0.0, 1.0);

        vec3 coralSandCol = mix(vec3(0.28, 0.34, 0.30), vec3(0.47, 0.48, 0.37), sandVar * 0.75 + sandGrain * 0.25);
        vec3 reefRockCol  = mix(vec3(0.07, 0.11, 0.11), vec3(0.19, 0.21, 0.14), fbm2D(wXZ * 2.8));
        vec3 terrainAlbedo = mix(coralSandCol, reefRockCol, finalRock);

        // Turtle's silky-smooth soft SDF cast shadow gliding across the uneven 3D seabed!
        float turtleShadow = calculateTurtleSoftShadow(sandPos + sandNor * 0.03, sunDir, 0.10, 10.0, 4.8);

        // Vivid chromatic caustics wrapping across sand ripples & rocky reef ledges!
        vec3 causticsRGB    = evaluateUnderwaterCausticsRGB(sandPos, sunDir);
        float caustDistFade = exp(-sandDist * 0.082);

        float sunDiff = clamp(dot(sandNor, sunDir), 0.0, 1.0);
        vec3 bedLight = vec3(0.0);
        bedLight += sunDiff * turtleShadow * sunColor * 0.96;
        bedLight += causticsRGB * (0.12 + 0.88 * sunDiff) * turtleShadow * caustDistFade * mix(1.65, 1.25, finalRock);
        float bedAO = evaluateSeabedCavityAO(sandPos.xz, bedData.x, finalRock);
        bedLight += vec3(0.032, 0.155, 0.265) * (0.32 + 0.68 * clamp(sandNor.y, 0.0, 1.0)) * bedAO;
        bedLight *= (0.45 + 0.55 * bedAO);

        vec3 bedCol = terrainAlbedo * bedLight;

        // Subtle wet sparkle on sand crests and rocky reef facets
        vec3 halfVec = normalize(sunDir + viewDir);
        float sparkle = pow(clamp(dot(sandNor, halfVec), 0.0, 1.0), mix(44.0, 22.0, finalRock))
                      * (0.35 + 0.65 * sandGrain) * turtleShadow * caustDistFade;
        bedCol += vec3(0.45, 0.88, 0.95) * sparkle * 0.30;

        // Seamless Beer-Lambert atmospheric depth fade into the misty sapphire abyss
        float horizonFade = smoothstep(26.5, 9.5, sandDist);
        vec3 waterAbsorb  = exp(-max(sandDist - 2.0, 0.0) * vec3(0.22, 0.112, 0.072)) * horizonFade;
        color = mix(oceanBg, bedCol, waterAbsorb);
    }

    // 3. True 3D raymarched volumetric underwater light shafts (wrapping around & in front of turtle!)
    color += evaluateVolumetricGodRays(uCamPos, rayDir, sunDir, finalHitDist, fragCoord);

    // 4. Sparse occasional rising 3D procedural air bubbles
    color = compositeRisingBubbles(color, uCamPos, rayDir, sunDir, finalHitDist);

    // 5. 3D drifting marine snow bokeh
    color += evaluateMarineSnow(uCamPos, rayDir, min(finalHitDist, 12.0));

    // ACES Filmic tonemapping + contrast polish + gamma
    color = tonemapACES(color * 1.15);
    color = pow(color, vec3(1.0 / 2.2));
    color = smoothstep(-0.015, 1.015, color);

    // Delicate cinema vignette
    vec2 uv = vUv;
    color *= 0.78 + 0.22 * pow(16.0 * uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y), 0.20);

    // Anti-banding dither
    color += (hash12(fragCoord + fract(uTime) * 37.0) - 0.5) / 255.0;

    gl_FragColor = vec4(color, 1.0);
}
`;
