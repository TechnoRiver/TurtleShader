window.PELAGIC = `// TurtleShader | Pelagic • all positions and detail evaluated procedurally
// Derived from TechnoRiver's original shader. Distances are in scene units.
uniform int uReef, uFish, uSamples;
uniform float uAperture, uFocus, uExposure, uShafts, uSunRadius;
float pixel;
float saturate(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float fall(float a,float b,float x){return 1.-smoothstep(a,b,x);}
uniform float uTime;
uniform vec2  uResolution;
uniform vec3  uCamPos;
uniform vec3  uCamTarget;
uniform float uCamFov;
uniform float uSwimSpeed;
uniform int   uQuality; // 0 = Fast, 1 = Balanced, 2 = High

// Turtle SDF sculpt controls. Defaults (1.0, or 0.0 for signed offsets)
// apply to the revised proportions.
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
uniform float uVoronoiScale;     // 0.55 .. 1.80, narrower <-> wider central row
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
// Neck & head lead the turn FIRST (~0.68s ahead, looking ~9 deg into the turn),
// followed by a delayed banking roll (~9.5 deg tilt) and gentle body steering yaw (~6.5 deg).
vec3 evaluateSwimTurn(float time) {
    float t = time * uSwimSpeed;
    float leadSignal   = evaluateSwimTurnSignal(t + 0.68);
    float followSignal = evaluateSwimTurnSignal(t);

    float headTurnYaw  = leadSignal   * 0.16; // ~9.2 deg neck-first look into turn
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

    // Natural buoyancy heave (~0.042) & subtle forward-aft glide surge synced to flipper power stroke
    localPos.y -= -0.042 * sin(phase - 0.55);
    localPos.z -=  0.055 * cos(phase - 0.30);

    // Graceful pitch tilt (~2.6 deg), banking roll into turns, and gentle steering yaw
    float bodyPitch = 0.045 * cos(phase - 0.45);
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

// Head landmarks and deformation are shared by the SDF and all surface evaluations.
vec3 headCoord(vec3 p){
    vec3 q=(p-vec3(0.,.277,1.24))/(1.19*uHeadSize);
    q.y-=.091*q.z;
    q.z/=.915+.42*uSnoutShape*smoothstep(-.03,.08,q.z);
    q.xz=rotate2D(.175)*q.xz;
    q.y+=.003*sin(14.*q.x);
    return q;
}
vec3 eyeCoord(vec3 q){
    vec3 r=vec3(abs(q.x)-.154*uEyeSpacing,q.y-.039-uEyeForward*.045,q.z-.087-uEyeForward*.108);
    r.xz=rotate2D(.39)*r.xz;
    r.y-=.13*r.z;
    return r;
}
vec3 noseCoord(vec3 q){return vec3(abs(q.x)-.040,q.y-.070,q.z-.274);}
float mouthY(vec3 q){return -.061+.014*smoothstep(.035,.235,q.z)-.019*smoothstep(.241,.333,q.z);}
float blink(){
    float t=mod(uTime+4.65,7.8);
    return smoothstep(7.28,7.47,t)*fall(7.50,7.78,t);
}
float neckFold(vec3 p){
    float compress=evaluateSwimTurn(uTime).x*p.x*14.;
    return sin((p.z-.75)*(73.+compress*25.)+p.y*12.+1.2*sin(17.*p.y+9.*p.x))*(1.+compress);
}
float horn(vec3 p,vec3 r){
    vec3 t=abs(p/r);
    return (pow(dot(t*t,t),1./3.)-1.)*min(r.x,min(r.y,r.z));
}

vec3 signedDistanceFrontFlipper(vec3 bodyPos) {
    float phase = getSwimPhase();

    vec3 shoulderPivot = vec3(0.49, -0.07, 0.652);
    vec3 localP = vec3(abs(bodyPos.x) - shoulderPivot.x, bodyPos.y - shoulderPivot.y, bodyPos.z - shoulderPivot.z);

    localP.xz = rotate2D(0.018) * localP.xz;

    // 1. Primary shoulder flapping stroke with subtle asymmetric turning bias
    // (outer flipper sweeps slightly deeper to power the banked turn)
    float sideSign = (bodyPos.x >= 0.0) ? 1.0 : -1.0;
    float turnFollow = evaluateSwimTurnSignal(uTime * uSwimSpeed);
    float turnAsymBias = -sideSign * turnFollow * 0.105;
    float baseFlapAngle = asymmetricStroke(phase) * 0.33 + 0.19 + turnAsymBias;
    localP.xy = rotate2D(-baseFlapAngle) * localP.xy;

    float flipperScale = max(uFlipperSize, 0.20);
    localP /= flipperScale;
    float flipperLength = 1.305;
    float spanU = clamp(localP.x / flipperLength, 0.0, 1.0);

    // 2. Progressive spanwise hydrofoil flex (tip gracefully lags shoulder)
    float spanwiseLag = (asymmetricStroke(phase - spanU * 1.15) - asymmetricStroke(phase)) * 0.52 * pow(spanU, 1.40);
    float naturalArch = -0.245 * pow(spanU, 1.75) * uFlipperCurve;
    localP.y -= (spanwiseLag + naturalArch);

    // 3. Sweeping crescent curve backward + figure-8 fore-aft sweep
    float crescentCurveZ = (-0.34 * pow(spanU, 1.50) + 0.17 * sin(spanU * PI)) * uFlipperCurve;
    float figureEightZ   = cos(phase - spanU * 0.85) * 0.22 * spanU;
    localP.z -= (crescentCurveZ + figureEightZ);

    // 4. Hydrodynamic feathering twist
    float featherTwist = cos(phase - spanU * 0.90) * 0.34 * spanU - 0.10 * spanU;
    localP.yz = rotate2D(-featherTwist) * localP.yz;

    // 5. Streamlined airfoil chord & thickness
    float bladeArch = sin(pow(spanU, 0.70) * PI);
    float chordHalfWidth = (0.16 + 0.12 * bladeArch) * (1.0 - 0.85 * pow(spanU, 2.4)) + 0.055 * (1.0 - spanU);

    float leadingEdgeBias = smoothstep(-chordHalfWidth, chordHalfWidth, localP.z);
    float bladeThickness  = mix(0.118, 0.025, pow(spanU, 0.62)) * mix(0.54, 1.25, leadingEdgeBias);

    float normChord = clamp(localP.z / max(chordHalfWidth, 0.04), -1.0, 1.0);
    float camberedY = localP.y - 0.018 * (1.0 - normChord * normChord) * (1.0 - 0.5 * spanU);

    float spanClampDist = max(-localP.x, localP.x - flipperLength);
    vec2 sectionRadii = vec2(max(bladeThickness, 0.014), max(chordHalfWidth, 0.04));
    float sectionDist = (length(vec2(camberedY, localP.z) / sectionRadii) - 1.0) * min(sectionRadii.x, sectionRadii.y);

    float bladeDist    = length(vec2(max(0.,spanClampDist), max(sectionDist, 0.0))) + min(max(spanClampDist, sectionDist), 0.0) - 0.014;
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
    vec3 hipPivot = vec3(0.53, -0.102, -1.02);
    vec3 localP = vec3(abs(bodyPos.x) - hipPivot.x, bodyPos.y - hipPivot.y, bodyPos.z - hipPivot.z);

    localP.xz = rotate2D(0.46) * localP.xz;
    float rudderWave = sin(phase - 1.9) * 0.15 - 0.64;
    localP.yz = rotate2D(rudderWave) * localP.yz;

    float rearScale = max(uRearFlipperSize, 0.20);
    localP /= rearScale;
    float rearLength = 0.68;
    float spanU = clamp(-localP.z / rearLength, 0.0, 1.0);
    localP.y -= sin(phase - 1.9 - spanU * 0.9) * 0.06 * spanU * spanU;
    localP.x -= 0.08 * sin(spanU * PI);

    float chordHalfWidth = (0.12 + 0.095 * sin(pow(spanU, 0.75) * PI)) * (1.0 - 0.42 * pow(spanU, 2.5)) + 0.035 * (1.0 - spanU);
    float bladeThickness = mix(0.065, 0.020, pow(spanU, 0.65));

    float spanClampDist = max(localP.z, -localP.z - rearLength);
    vec2 sectionRadii = vec2(chordHalfWidth, bladeThickness);
    float sectionDist = (length(vec2(localP.x, localP.y) / sectionRadii) - 1.0) * min(sectionRadii.x, sectionRadii.y);
    float rearDist = length(vec2(max(0.,spanClampDist), max(sectionDist, 0.0))) + min(max(spanClampDist, sectionDist), 0.0) - 0.01;

    float wrapAngle = atan(localP.y / max(bladeThickness, 0.015), localP.x / max(chordHalfWidth, 0.04));
    return vec3(rearDist * 0.75 * rearScale, spanU, wrapAngle);
}

// Master Turtle SDF: returns vec4(signedDistance, materialId, paramA, paramB)
vec4 mapTurtle(vec3 worldPos) {
    vec3 bodyPos = transformToTurtleBodySpace(worldPos);
    float phase  = getSwimPhase();

    // --- A. CARAPACE AND ANTERIOR COLLAR ---
    float normZ = (bodyPos.z + 0.16) / 1.10;
    float widthProfile = 0.85 + 0.19 * smoothstep(-0.85, 0.40, normZ);
    float rearSlope    = -0.08 * fall(-1.00, -0.10, normZ);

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
    float domeDist = sdEllipsoid(domeSample, vec3(0.95, 0.635, 1.22)) * shellLipschitz;
    float dorsalKeel = 0.012 * exp(-shellPos.x * shellPos.x * 15.0) * fall(0.0, 1.08, abs(shellPos.z));
    domeDist -= dorsalKeel * shellLipschitz;

    // Flared marginal rim around the perimeter
    float radialFactor = length(shellPos.xz / vec2(0.95, 1.22));
    float rimFlare = 0.030 * exp(-sq((shellPos.y + 0.025) * 8.5)) * smoothstep(0.42, 0.88, radialFactor);
    domeDist -= rimFlare * shellLipschitz;

    // Pronounced anterior nuchal collar ridge arching cleanly over the neck opening!
    // Matches the curved rolled shell lip framing the neck in the reference photograph.
    vec3 collarRel = bodyPos - vec3(0.0, 0.082, 0.951);
    float collarArchR = length(vec2(collarRel.x * 0.86, max(collarRel.y, -0.05) * 1.15));
    float collarDist  = length(vec2(collarArchR - 0.292, collarRel.z + 0.06 * collarRel.x * collarRel.x)) - 0.052;
    // Keep collar arch only along the upper/side rim of the neck opening
    collarDist = smoothMax(collarDist, -(bodyPos.y + 0.05), 0.03);
    domeDist = smoothMin(domeDist, collarDist, 0.055);

    // Carve subtle recessed dark neck-opening pocket just inside the anterior collar lip
    float neckPocket = sdEllipsoid(bodyPos - vec3(0.0, 0.09, 1.052), vec3(0.304, 0.28, 0.221));
    float carapaceDist = smoothMax(domeDist, -(shellPos.y + 0.080), 0.055);
    carapaceDist = smoothMax(carapaceDist, -neckPocket, 0.022);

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
    float plastronDist = sdEllipsoid(bellyPos, vec3(0.86, 0.283, 1.067)) * bellyLipschitz;
    plastronDist = smoothMax(plastronDist, -(bellyPos.y + 0.25), 0.06);
    plastronDist = smoothMax(plastronDist,  bellyPos.y - 0.03, 0.05);

    if (plastronDist < bestHit.x) {
        bestHit = vec4(plastronDist, MAT_PLASTRON, 0.0, 0.0);
    }

    vec3 headFrame=transformToHeadSpace(bodyPos);
    vec3 headShape=headCoord(headFrame);
    vec3 q=headShape;
    vec3 neck=headFrame;
    neck.y+=.04*sin(6.1*(neck.z-.63));
    float neckDist=sdTaperedCapsule(neck,vec3(0.,.035,.595),vec3(0.,.227,1.24),.248,.210);
    if(abs(neckDist)<.04)neckDist+=.0047*neckFold(headFrame)*fall(1.09,1.24,headFrame.z);
    float taper=1.-(.32+.23*uSnoutShape)*smoothstep(.0,.31,q.z);
    float headDist=sdEllipsoid(vec3(q.x/taper,q.y,q.z),vec3(.197,.178,.29));
    vec3 beak=q-vec3(0.,.004,.213);
    beak.y+=.45*max(0.,q.z-.245);
    headDist=smoothMin(headDist,horn(beak,vec3(.101*taper+.023,.092,.106)),.052);
    headDist=smoothMin(headDist,sdEllipsoid(q-vec3(0.,-.077,.095),vec3(.149,.091,.206)),.042);
    headDist=smoothMin(headDist,sdEllipsoid(vec3(abs(q.x)-.105,q.y+.023,q.z-.025),vec3(.086,.093,.131)),.035);
    float lip=sdEllipsoid(vec3(q.x,q.y-mouthY(q),q.z-.174),vec3(.197,.003,.163));
    headDist=smoothMax(headDist,-lip,.0045);
    headDist=smoothMax(headDist,.015-length(noseCoord(q)),.007);
    vec3 eye=eyeCoord(q);
    float radius=length(eye.yz/vec2(.056,.067));
    float ring=length(vec2(eye.x-.009,(radius-1.11)*.06))-.012;
    headDist=smoothMin(headDist,ring,.016);
    float b=blink();
    float socket=sdEllipsoid(eye-vec3(.021,0.,0.),vec3(.067,.049,.061));
    headDist=smoothMax(headDist,-socket,.008);
    float globe=sdEllipsoid(eye+vec3(.009,0.,0.),vec3(.052,.053,.062));
    float slit=max(eye.y-.043+b*.069,-eye.y-.037+b*.016)+.009*sq(eye.z/.055);
    headDist=smoothMin(headDist,max(globe-.005,-slit),.005);
    float scale=1.19*uHeadSize*min(1.,1.+uSnoutShape*.42);
    float eyeDist=globe*scale;
    float skinDist=smoothMin(neckDist,headDist*scale,.066);
    float brisket=sdEllipsoid(bodyPos-vec3(0.,-.064,.518),vec3(.625,.217,.495));
    skinDist=smoothMin(skinDist,brisket,.098);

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
            bestHit = vec4(organicJoin, MAT_FLIPPER, flipperU + (frontFlipper.x < rearFlipper.x ? 0. : 2.), flipperV);
        } else {
            bestHit = vec4(organicJoin, MAT_SKIN, headShape.z, headShape.y);
        }
    }

    if(eyeDist<bestHit.x)bestHit=vec4(eyeDist,MAT_EYE,eye.yz);
    return bestHit;
}
// ============================================================================
// 6. DETAILED MULTI-OCTAVE FBM TERRAIN SEA BED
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
        float amp  = mix(0.09, 0.24, rockMask) * fall(2.5, 16.0, dist);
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
    int maxSteps = (uQuality == 0) ? 92 : ((uQuality == 1) ? 136 : 182);

    vec4 hitResult = vec4(-1.0);
    for (int i = 0; i < 182; i++) {
        if (i >= maxSteps || t > tMax) break;
        vec4 h = mapTurtle(rayOrigin + rayDir * t);
        if (h.x < 0.00056 * (1.0 + 0.20 * t)) {
            hitResult = h;
            hitDist = t;
            break;
        }
        t += h.x * (h.x<0.09 ? 0.82 : 0.94);
    }
    return hitResult;
}

// Silky-smooth soft SDF penumbra shadow cast by the turtle
float calculateTurtleSoftShadow(vec3 origin, vec3 lightDir, float minT, float maxT, float softness) {
    vec2 bs = intersectBoundingSphere(origin, lightDir, vec3(0.0, 0.02, 0.12), 3.70);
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
// Surface evaluation. All fields, including colour and roughness, use rest coordinates.
struct Skin { vec3 pigment; float rough, height, cavity, transmission; };
vec2 domeUV(vec3 p){
    vec2 uv=vec2(p.x/(.95*(.85+.19*smoothstep(-.85,.4,(p.z+.16)/1.10))), (p.z+.16)/(1.22*uShellLength))/uShellArea;
    float r=length(uv);
    return uv*atan(r,max(.01,(p.y+.025+.08*fall(-1.,-.1,p.z))/uShellDome/.56))/(max(.02,r)*1.57);
}
// Power diagram on an azimuthal projection of the shell. The centre row
// straddles the sagittal plane, with four costal sites mirrored on either side.
vec2 site(int i){
    if(i<5){
        float k=float(i)-2.;
        return vec2(0.,k*(.315+.017*abs(k)));
    }
    float k=float(i-5)-1.5;
    return vec2(.522-.047*k*k+.017*k,k*.338);
}
Skin carapace(vec3 p){
    vec2 uv=domeUV(p);
    vec2 w=uv+.023*uVoronoiJitter*(vec2(fbm2D(uv*5.),fbm2D(uv*5.+5.))-.47);
    vec2 x=vec2(abs(w.x),w.y);
    float rimR=length(w);
    float best=9.,nextD=9.,id=0.;
    vec2 local=vec2(0.),second=local;
    for(int i=0;i<9;i++){
        vec2 c=site(i);
        c.x*=mix(.73,1.23,smoothstep(.55,1.8,uVoronoiScale));
        c+=.056*uVoronoiJitter*(hash22(vec2(float(i),.2))-.5);
        if(i<5)c.x=0.;
        vec2 d=x-c;
        float power=dot(d,d)-(i<5?.0:.018);
        if(power<best){
            nextD=best; second=local; best=power;local=d;id=float(i);
        }else if(power<nextD){nextD=power;second=d;}
    }
    float margin=.791+.021*sin(8.*w.y);
    float edge=(nextD-best)/max(.001,2.*length(local-second));
    float ang=atan(w.x,w.y)*3.50140875;
    if(rimR>margin){
        local=vec2((fract(ang)-.5)*.23,rimR-margin-.12);
        id=18.+floor(ang);
        edge=(.5-abs(fract(ang)-.5))*.23;
    }else if(id<4.5)local.x*=sign(w.x);
    else if(w.x<0.)id+=6.;
    edge=min(edge,abs(rimR-margin));
    float seed=hash11(id+3.41);
    vec2 from=local+vec2(.064*sin(seed*17.),.043+.112*seed);
    float a=atan(from.y,from.x);
    float r=length(from);
    float clouds=fbm2D(uv*7.+seed*2.);
    float warp=valueNoise2D(w*9.)-.5;
    float rays=a*8.+warp*1.25+seed*71.;
    float fan=fbm2D(vec2(rays,r*7.));
    float silk=valueNoise2D(vec2(rays*8.,r*29.));
    float fibre=smoothstep(.6,.92,silk)*smoothstep(.025,.13,r);
    float patina=fbm2D(uv*48.+3.*warp);
    float pits=valueNoise3D(p*189.);
    float ring=.5+.5*sin(r*249.+warp*5.);
    float wear=smoothstep(.465,.826,.45*clouds+.47*fan+.38*(patina-.44)+.08*warp);
    float fossil=smoothstep(.553,.84,.38*clouds+.46*patina+.23*pits);
    vec3 col=mix(vec3(.010,.018,.021),vec3(.030,.079,.094),smoothstep(.27,.69,clouds*.56+.44*fan));
    col=mix(col,vec3(.338,.185,.055),wear*.93);
    col=mix(col,vec3(.52,.39,.172),fossil*.72);
    col+=vec3(.064,.057,.035)*fibre*(.15+.85*patina);
    col*=.48+.50*patina+.32*pits+.19*ring;
    float seam=fall(.00045,.0023+pixel*.4,edge);
    float bevel=fall(.0,.009,edge);
    col=mix(col*(1.-.42*bevel),vec3(.48,.38,.204),seam*(.48+.43*pits));
    float scratch=fall(.0,.037,abs(sin(dot(uv,vec2(111.,156.))+warp*2.)))*smoothstep(.48,.69,patina);
    col+=scratch*.105;
    float h=-.00165*bevel*uVoronoiDepth+.00052*patina+.00047*fibre+.00015*ring+.00035*pits-.00038*scratch;
    return Skin(col,.327+.21*patina+.17*wear+.1*bevel,h,1.-.33*bevel,.0);
}
// Scale relief and pigment are sampled together. Recompute span and angle at
// each world-space offset to differentiate the actual flexed flipper surface.
Skin blade(vec3 p,bool rear){
    vec3 f=rear?signedDistanceRearFlipper(p):signedDistanceFrontFlipper(p);
    float u=f.y,v=f.z;
    float lead=fall(.1,1.05,abs(v));
    float root=fall(.0,.32,u);
    vec2 coord=vec2(u*(rear?15.:30.)+2.7*(1.-exp(-12.*u)),v*(rear?4.:5.6));
    coord.x+=.32*sin(coord.y*.52)+.14*sin(coord.y*2.);
    coord.y+=.26*sin(coord.x*.72);
    coord+=.34*(hash22(floor(coord*.001)+.2)-.5);
    vec3 cell=voronoiWorley2D(coord,.88);
    vec3 row=voronoiWorley2D(vec2(u*11.8,v*2.1+.1*sin(35.*u)),.38);
    cell=mix(cell,row,smoothstep(.39,.61,lead*(1.-root)));
    float grain=valueNoise2D(coord*4.1);
    float sc=smoothstep(.012,.064+.025*grain,cell.x);
    float dome=smoothstep(.01,.24,cell.x);
    vec3 col=mix(vec3(.008,.018,.023),vec3(.029,.052,.06),cell.y);
    col*=.53+.61*grain+.45*valueNoise2D(coord*1.7);
    col+=vec3(.08,.06,.035)*smoothstep(.76,.96,grain);
    col=mix(col,vec3(.145,.125,.079),smoothstep(.01,.6,-sin(v))*.45);
    col=mix(vec3(.353,.317,.239)*(.6+.8*grain),col,sc);
    float h=(.0022+.0021*lead)*dome+.00045*grain+.0015*lead*sc*fract(u*11.8);
    return Skin(col,mix(.61,.36,sc)+.08*grain,h,.64+.36*dome,.065+.34*u);
}
Skin leather(vec3 p){
    vec3 hp=transformToHeadSpace(p);
    vec3 q=headCoord(hp);
    float neck=fall(-.20,-.043,q.z);
    float under=fall(-.161,-.03,q.y);
    float phi=atan(abs(q.x),q.y);
    vec2 uv=vec2(q.z,phi*.175);
    vec2 small=vec2(hp.z,atan(abs(hp.x),hp.y-.16)*.16);
    float noise=valueNoise3D(q*142.);
    vec3 big=voronoiWorley2D(uv*vec2(18.8,20.6)+.030*noise+vec2(.13*sin(44.*uv.y),.22*cos(28.*uv.x)),.99);
    float folds=neckFold(hp);
    vec3 fine=voronoiWorley2D(small*vec2(56.,64.)+.18*folds+.065*noise,.95);
    float blend=max(under,neck);
    float plate=smoothstep(.013,.065,big.x);
    float pebble=smoothstep(.0,.081,fine.x);
    float ridges=.5+.5*sin(167.*hp.z+32.*hp.y+2.4*folds+noise);
    vec3 col=mix(vec3(.014,.022,.023),vec3(.045,.060,.045),big.y);
    col=mix(vec3(.422,.402,.294),col,plate);
    vec3 throat=mix(vec3(.032,.031,.018),vec3(.161,.152,.098)+.074*fine.y,pebble);
    col=mix(col,throat*(.80+.152*folds+.21*ridges),blend);
    float brow=length(eyeCoord(q).yz/vec2(.056,.067));
    float lid=fall(1.18,1.51,brow)*smoothstep(.09,.135,abs(q.x));
    float crease=.5+.38*sin(brow*42.+noise)*smoothstep(.71,1.16,brow)+.25*(noise-.5);
    col=mix(col,vec3(.081,.091,.058)*(.47+.65*crease)*(1.-.76*blink()*fall(.001,.006,abs(eyeCoord(q).y+.024))),lid);
    float hornMask=smoothstep(.18,.269,q.z+.019*noise-.46*q.y);
    float strand=valueNoise2D(vec2(abs(q.x)*182.+q.z*115.,q.y*25.));
    col=mix(col,vec3(.27,.216,.124)*(.66+.41*strand+.27*noise),hornMask);
    float lip=fall(.002,.007,abs(q.y-mouthY(q)))*smoothstep(.041,.136,q.z);
    float nose=fall(.009,.023,length(noseCoord(q)));
    float cavity=1.-.87*max(nose,lip);
    col*=cavity*(.57+.52*noise+.33*valueNoise3D(q*37.));
    float h=mix(.0025*smoothstep(.006,.15,big.x),.00125*pebble+.00041*ridges,blend);
    h=mix(h,.00067*crease,lid);
    h=mix(h,.0007*strand,hornMask)+.00035*noise;
    return Skin(col,.45+.18*blend+.08*noise,h,cavity*(.63+.37*mix(plate,pebble,blend)),.062);
}
Skin surface(vec3 pos,vec4 hit){
    vec3 p=transformToTurtleBodySpace(pos);
    if(hit.y==MAT_CARAPACE)return carapace(p);
    if(hit.y==MAT_FLIPPER)return blade(p,hit.z>1.5);
    if(hit.y==MAT_SKIN)return leather(p);
    if(hit.y==MAT_PLASTRON){
        vec3 cell=evaluatePlastronScutes(p);
        float b=smoothstep(.0,.016,cell.x);
        float n=fbm2D(p.xz*18.);
        return Skin(vec3(.36,.272,.144)*(.5+.82*n)*(.39+.61*b),.57,.002*b+.0007*n,.6+.4*b,.025);
    }
    vec2 e=hit.zw;
    float r=length(e);
    float iris=smoothstep(.023,.03,r)*fall(.038,.047,r);
    float fiber=valueNoise2D(vec2(atan(e.y,e.x)*31.,r*62.));
    return Skin(vec3(.001,.002,.004)+vec3(.038,.023,.006)*iris*(.32+.61*fiber),.139,0.,1.,0.);
}
vec3 geometryNormal(vec3 p){
    vec3 grad=vec3(0.);
    for(int i=0;i<4;i++){
        vec3 dir=vec3(i==0||i==3?1.:-1.,i==1||i==3?1.:-1.,i>=2?1.:-1.);
        grad+=dir*mapTurtle(p+dir*.0011).x;
    }
    return normalize(grad);
}
vec3 normalAndSkin(vec3 p,vec4 hit,vec3 n,out Skin mat){
    vec3 s=normalize(cross(abs(n.y)<.89?vec3(0,1,0):vec3(1,0,0),n)),t=cross(n,s);
    float stepSize=clamp(pixel*.8,.00085,.0045);
    vec3 heights=vec3(0.);
    for(int j=0;j<3;j++){
        vec3 v=j==0?vec3(0.):j==1?s:t;
        Skin sampleMat=surface(p+stepSize*v,hit);
        if(j==0)mat=sampleMat;
        heights[j]=sampleMat.height;
    }
    vec2 g=(heights.yz-heights.xx)/stepSize;
    g*=min(.45,.59/max(.001,length(g)));
    return normalize(n-g.x*s-g.y*t);
}

// Shared moving surface coordinates for beams and caustics
vec2 waveUV(vec3 p,vec3 sun){
    vec2 uv=p.xz-p.y*sun.xz/max(.25,sun.y);
    return uv+vec2(0.,getSwimTravelZ()*.15);
}
float waves(vec2 uv){
    float w=sin(uv.y*3.1+uTime*.55)*.23+cos(uv.x*2.8-uTime*.45)*.17;
    return .46+.25*sin(uv.x*6.+uv.y*3.+w*5.)+.24*sin(uv.y*7.-uv.x*3.-w*6.);
}
vec3 background(vec3 rd, vec3 sun){
    float a=smoothstep(-.38,.61,rd.y);
    float b=pow(saturate(dot(normalize(vec3(-.92,.56,-.22)),rd)),4.);
    return mix(vec3(.0015,.015,.055),vec3(.006,.132,.252),a)+vec3(.010,.114,.174)*b;
}
vec3 shafts(vec3 ro,vec3 rd,vec3 sun,float depth){
    int count=(uQuality==0?6:uQuality==1?11:18);
    float dt=min(depth,11.)/float(count);
    float z=dt*(.32+.33*hash12(gl_FragCoord.xy)),sum=0.;
    for(int i=0;i<18;i++){
        if(i>=count)break;
        vec3 p=ro+rd*z;
        vec2 uv=waveUV(p,sun);
        float curtain=dot(uv,vec2(.67,-.74))+.12*sin(uv.y*2.+uTime*.2);
        float k=waves(uv*.63);
        float beam=smoothstep(.24,.98,.4*k+.73*valueNoise2D(vec2(curtain*5.,uv.y*.68-uTime*.14)));
        float local=length((p-vec3(0.,.13,0.))/vec3(.97,.67,1.28));
        float lit=mix(.08,1.,smoothstep(.6,1.3,local));
        sum+=beam*exp(-z*.235)*dt*smoothstep(-.6,2.65,p.y)*smoothstep(.34,2.48,z)*lit;
        z+=dt;
    }
    float phase=.045+.92*pow(max(0.,dot(rd,normalize(vec3(-.87,.49,-.18)))),3.);
    return vec3(.106,.258,.316)*phase*sum*uShafts;
}
// Ellipsoid body, caudal fin and dorsal sail. Fish swim in a world-space
// school behind the near subject. Analytic silhouettes avoid a second scene march.
vec3 school(vec3 ro,vec3 rd,vec3 fog,float depth){
    vec3 color=fog;
    vec3 axis=vec3(.81388,0.,-.58104),back=vec3(.58104,0.,.81388);
    for(int i=0;i<7;i++){
        float j=float(i),side=i<3?1.:-1.;
        float t=uTime*.54+j;
        float range=6.7-.38*j;
        vec2 at=i==0?vec2(-.412,.185):i==1?vec2(-.445,.117):i==2?vec2(-.426,.046):i==3?vec2(.435,.118):i==4?vec2(.486,-.103):i==5?vec2(.448,-.222):vec2(.70,.167);
        at+=vec2(.016*sin(t*.73)+.018*sin(uTime*.43),.018*cos(t)+.017*sin(t*1.6));
        vec3 center=vec3(0.,-.06,.435)+back*(2.98-range)+axis*(range*at.x)+vec3(0.,range*(at.y+.117*(2.98/range-1.)),0.);
        vec3 rel=center-ro;
        float d=dot(rel,back)/min(-.001,dot(rd,back));
        if(dot(rd,back)>-.08||d<.1||d>depth)continue;
        float scale=range*(.032+.010*hash11(5.04*j));
        vec3 diff=(rd*d-rel)/scale;
        vec2 uv=vec2(dot(diff,axis)*side,diff.y);
        if(dot(uv,uv)>3.6)continue;
        uv=rotate2D(.12*sin(2.*t))*uv;
        float swing=sin(14.*t);
        uv.y+=.066*sin(4.*uv.x+14.*t)*smoothstep(.1,1.3,-uv.x);
        float r=length(uv*vec2(1.,1.54+.23*uv.x));
        float tail=max(abs(uv.y)-.56*(-uv.x-.65),max(uv.x+.71,-uv.x-1.46+.17*cos(5.*uv.y)+.11*swing));
        float fin=length((uv-vec2(-.25,.03))*vec2(1.33,1.38));
        float shape=min(min(r-1.,tail),fin-1.);
        float coverage=fall(-.044,.049,shape);
        if(coverage==0.)continue;
        float nz=sqrt(max(0.,1.-r*r));
        float shine=.31+.65*max(0.,dot(vec3(uv.x,1.54*uv.y,nz),vec3(-.42,.85,.31)));
        vec3 pigment=mix(vec3(.012,.029,.052),vec3(.032,.158,.31),hash11(23.75*j));
        if(i==2||i==6)pigment=mix(vec3(.16,.232,.163),vec3(.016,.042,.056),smoothstep(-.3,.16,sin(uv.x*16.)));
        vec3 c=pigment*shine+.018*pow(nz,6.);
        if(r>1.)c=tail<.04&&i!=2?vec3(.44,.254,.013)*(.57+.22*cos(26.*uv.y)):pigment*.63;
        c*=.79+.18*valueNoise2D(uv*37.)+.2*valueNoise2D(uv*52.);
        c*=1.-.49*fall(.0,.032,abs(length((uv-vec2(.61,.0))*vec2(1.,.51))-.334))*smoothstep(0.,.19,uv.x);
        c=mix(c,pigment*.42,fall(.09,.12,length((uv-vec2(.13,-.13))*vec2(.48,1.))));
        c+=vec3(.072,.136,.17)*pow(saturate(uv.y*1.51),5.)*fall(.96,1.,r);
        c=mix(c,vec3(.003),fall(.062,.106,length(uv-vec2(.68,.116))));
        c+=.12*fall(.0,.039,length(uv-vec2(.71,.141)));
        color=mix(color,c,coverage*(.86-.05*(range-4.)));
    }
    return color;
}
float smith(float n,float a2){return 2.*n/max(.0001,n+sqrt(a2+(1.-a2)*n*n));}
float fresnel(float n,float f){return f+(1.-f)*pow(1.-saturate(n),5.);}
vec3 lightTurtle(vec3 p,vec3 v,vec3 l,vec4 hit){
    vec3 gn=geometryNormal(p);
    Skin m;
    vec3 n=normalAndSkin(p,hit,gn,m);
    vec3 h=normalize(l+v);
    float nl=saturate(dot(n,l)),nv=max(.001,dot(n,v)),nh=saturate(dot(n,h));
    float visibility=calculateTurtleSoftShadow(p+gn*.006,l,.013,3.1,8.);
    float ao=0.;
    for(int k=1;k<=4;k++){
        float d=.015*float(k*k);
        float dist=mapTurtle(p+gn*d).x;
        ao+=saturate(1.-dist/d)*.204;
    }
    ao=clamp(1.-ao,.21,1.)*m.cavity;
    vec2 uv=waveUV(p,l);
    float ripple=waves(uv);
    float glint=causticNetworkScalar(uv*.81,uTime*.47);
    float light=.81+.37*ripple+.53*glint;
    bool eye=hit.y==MAT_EYE;
    float f0=eye?.009:.0058;
    float a2=pow(m.rough,4.);
    float D=a2/(PI*sq(nh*nh*(a2-1.)+1.)+.00000001);
    float F=fresnel(dot(v,h),f0);
    float spec=D*F*smith(nl,a2)*smith(nv,a2)/max(.001,4.*nl*nv);
    vec3 sun=vec3(2.15,2.14,1.977)*light*nl*visibility;
    vec3 re=reflect(-v,n);
    vec3 env=mix(vec3(.008,.051,.078),vec3(.70,1.14,1.36),smoothstep(.46,.90,re.y));
    env*=.72+.46*waves(re.xz*3.);
    vec3 lit=sun*(m.pigment*(1.-F)+min(spec,2.5));
    vec3 sky=mix(vec3(.112,.182,.189),vec3(.352,.471,.526),saturate(.52+.48*gn.y));
    lit+=m.pigment*sky*ao;
    lit+=env*fresnel(nv,f0)*ao*(eye?1.34:.57)*(1.-.53*m.rough);
    if(eye)lit+=vec3(.57,.87,1.)*pow(saturate(dot(re,normalize(vec3(-.41,.78,.49)))),112.)*.65;
    if(m.transmission>.001){
        float trans=0.;
        for(int i=1;i<=3;i++){
            float q=.036*float(i);
            trans+=smoothstep(-.02,.028,mapTurtle(p-gn*.012+l*q).x)/3.;
        }
        lit+=vec3(.21,.145,.075)*trans*m.transmission*max(0.,-dot(l,gn))*ao;
    }
    return lit;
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
        float radius = (0.015 + 0.032 * pow(seedB, 1.8)) * smoothstep(0.0, 0.08, life) * fall(0.88, 1.0, life);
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

        if (randSeed.x > 0.48) {
            vec3 particlePos = 0.18 + 0.64 * randSeed;
            float dist = length(cellFrac - particlePos);
            float radius = (layer == 0 ? 0.034 : 0.025) + 0.021 * randSeed.y;
            float bokeh = fall(radius * 0.15, radius, dist);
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

vec3 trace(vec3 ro,vec3 rd,vec3 sun){
    float depth;
    vec4 hit=raymarchTurtle(ro,rd,depth);
    if(depth<0.)depth=26.;
    float sand=uReef==1?raymarchSeabed(ro,rd,depth):-1.;
    vec3 fog=background(rd,sun);
    vec3 c=fog;
    if(sand>0.){
        depth=sand;
        vec3 p=ro+rd*depth;
        float rock=evaluateSeabedData(p.xz).y;
        vec3 n=calculateSeabedNormal(p,depth,rock);
        vec3 albedo=mix(vec3(.31,.32,.228),vec3(.105,.121,.082),rock);
        vec3 caustic=evaluateUnderwaterCausticsRGB(p,sun);
        float vis=calculateTurtleSoftShadow(p+n*.05,sun,.05,8.,4.2);
        c=albedo*(vec3(.07,.185,.24)+saturate(dot(n,sun))*vis*(.67+.95*caustic));
    }else if(hit.y>0.){
        pixel=2.*depth*tan(radians(uCamFov)*.5)/min(uResolution.x,uResolution.y);
        c=lightTurtle(ro+rd*depth,-rd,sun,hit);
    }
    vec3 tr=exp(-max(.0,depth-1.55)*vec3(.168,.073,.038));
    c=mix(fog,c,tr);
    if(uFish==1&&depth>2.6)c=school(ro,rd,c,depth);
    c+=shafts(ro,rd,sun,depth);
    if(uReef==1)c=compositeRisingBubbles(c,ro,rd,sun,depth);
    return c+.73*evaluateMarineSnow(ro,rd,depth);
}
// Stratified samples for the pixel, lens and solar disk. Integrate linear
// radiance before applying the film curve. No history or intermediate maps.
vec2 disk(float u,float v){return sqrt(u)*vec2(cos(6.283185*v),sin(6.283185*v));}
void main(){
    vec2 xy=vUv*uResolution;
    mat3 cam=buildCameraMatrix(uCamPos,uCamTarget);
    float focal=1./tan(radians(uCamFov)*.5);
    vec3 sunlight=normalize(vec3(-.28,.901,.391));
    vec3 right=normalize(cross(sunlight,vec3(0.,0.,1.)));
    vec3 sum=vec3(0.);
    vec2 scramble=hash22(floor(xy));
    int count=max(1,uSamples);
    for(int j=0;j<64;j++){
        if(j>=count)break;
        float k=float(j),r=(k+.5)/float(count);
        vec2 jitter=fract(vec2(r,k*.618034)+scramble)-.5;
        vec2 lens=disk(r,k*.381966+scramble.x)*uAperture;
        vec2 light=disk(fract(k*.754877+scramble.y),k*.56984+scramble.x)*uSunRadius;
        if(count==1){jitter=vec2(0.);lens=light=vec2(0.);}
        vec2 uv=(2.*(xy+jitter)-uResolution)/min(uResolution.x,uResolution.y);
        vec3 ro=uCamPos+cam*vec3(lens,0.);
        vec3 rd=normalize(cam*vec3(uv/focal-lens/max(.2,uFocus),1.));
        vec3 sun=normalize(sunlight+light.x*right+light.y*cross(sunlight,right));
        sum+=trace(ro,rd,sun);
    }
    vec3 color=tonemapACES(sum*(uExposure/float(count)));
    color=pow(color,vec3(1./2.2));
    color*=1.-.21*dot(vUv-.5,vUv-.5);
    gl_FragColor=vec4(color+(scramble.x-.5)/255.,1.);
}

`;
