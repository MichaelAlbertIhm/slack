//! One rigged character, read from a GLB that follows the asset contract.
use crate::raster::{Style, linear, look};
use anyhow::{Context, Result, bail, ensure};
use avatar3d::{Mat4, Quat, Vec3, add, length, normalize, scale};
use std::collections::HashMap;

pub(crate) const MORPHS: [&str; 4] = ["blink", "mouthOpen", "smile", "frown"];

/// Every required joint with its required parent, parents first.
pub(crate) const SKELETON: [(&str, &str); 20] = [
    ("root", ""),
    ("hips", "root"),
    ("spine", "hips"),
    ("chest", "spine"),
    ("neck", "chest"),
    ("head", "neck"),
    ("leftShoulder", "chest"),
    ("leftUpperArm", "leftShoulder"),
    ("leftLowerArm", "leftUpperArm"),
    ("leftHand", "leftLowerArm"),
    ("rightShoulder", "chest"),
    ("rightUpperArm", "rightShoulder"),
    ("rightLowerArm", "rightUpperArm"),
    ("rightHand", "rightLowerArm"),
    ("leftUpperLeg", "hips"),
    ("leftLowerLeg", "leftUpperLeg"),
    ("leftFoot", "leftLowerLeg"),
    ("rightUpperLeg", "hips"),
    ("rightLowerLeg", "rightUpperLeg"),
    ("rightFoot", "rightLowerLeg"),
];

#[derive(Clone, Copy)]
pub(crate) struct Local {
    pub t: Vec3,
    pub r: Quat,
    pub s: Vec3,
}
pub(crate) struct Node {
    pub name: String,
    pub parent: Option<usize>,
    pub rest: Local,
}
pub(crate) struct Skin {
    pub joints: Vec<usize>,
    pub inverse_bind: Vec<Mat4>,
}
pub(crate) struct Mesh {
    pub node: usize,
    pub skin: Option<usize>,
    pub position: Vec<Vec3>,
    pub normal: Vec<Vec3>,
    /// Normals averaged over vertices in one place, so the outline has no gaps.
    pub ink: Vec<Vec3>,
    /// Linear base colour.
    pub color: Vec<Vec3>,
    pub joints: Vec<[u16; 4]>,
    pub weights: Vec<[f32; 4]>,
    pub triangles: Vec<[u32; 3]>,
    pub morphs: [Option<Vec<Vec3>>; 4],
    /// Drawn unlit: eyes and screens.
    pub flat: bool,
    /// Kind of shading, from the material name.
    pub look: usize,
    pub outlined: bool,
    pub two_sided: bool,
    /// Shown only while a clip uses this prop.
    pub prop: Option<String>,
    /// The same with fewer triangles, for small figures.
    pub small: Option<Box<Mesh>>,
}
impl Mesh {
    /// A copy that has only these triangles and their vertices.
    fn only(&self, triangles: &[[u32; 3]]) -> Self {
        let mut numbers = HashMap::new();
        let mut kept: Vec<usize> = vec![];
        let mut number = |i: u32| {
            *numbers.entry(i).or_insert_with(|| {
                kept.push(i as usize);
                kept.len() as u32 - 1
            })
        };
        let triangles = triangles.iter().map(|t| t.map(&mut number)).collect();
        fn pick<T: Copy>(all: &[T], kept: &[usize]) -> Vec<T> {
            // Joints and weights are missing without a skin.
            kept.iter().filter_map(|&i| all.get(i).copied()).collect()
        }
        Self {
            position: pick(&self.position, &kept),
            normal: pick(&self.normal, &kept),
            ink: pick(&self.ink, &kept),
            color: pick(&self.color, &kept),
            joints: pick(&self.joints, &kept),
            weights: pick(&self.weights, &kept),
            triangles,
            morphs: std::array::from_fn(|n| self.morphs[n].as_ref().map(|m| pick(m, &kept))),
            prop: self.prop.clone(),
            small: None,
            ..*self
        }
    }
}
/// What the model names in the `extras` of its asset block.
fn style(document: &gltf::Document) -> Style {
    let extras = document.as_json().asset.extras.as_ref();
    let extras: serde_json::Value = extras
        .and_then(|raw| serde_json::from_str(raw.get()).ok())
        .unwrap_or_default();
    let color = |key: &str| {
        let hex = extras[key].as_str()?.strip_prefix('#')?;
        u32::from_str_radix(hex, 16).ok().map(linear)
    };
    // Models made before the lines were darkened name the older, lighter brown.
    let ink = color("ink").filter(|c| *c != linear(0x3a2018));
    Style {
        ink: ink.unwrap_or(linear(0x2c1714)),
        shade: color("shade"),
        white: color("white"),
        gloss: extras["gloss"].as_f64().unwrap_or(0.) as f32,
    }
}
/// The index list for small sizes that a primitive names in `extras.coarse`.
fn coarse(gltf: &gltf::Document, primitive: &gltf::Primitive, blob: &[u8]) -> Option<Vec<u32>> {
    use gltf::accessor::{DataType, Iter};
    let raw = primitive.extras().as_ref()?;
    let extras: serde_json::Value = serde_json::from_str(raw.get()).ok()?;
    let number = extras["coarse"].as_u64()? as usize;
    let accessor = gltf.accessors().nth(number)?;
    let kind = accessor.data_type();
    let data = |_: gltf::Buffer| Some(blob);
    match kind {
        DataType::U16 => Some(Iter::<u16>::new(accessor, data)?.map(u32::from).collect()),
        DataType::U32 => Some(Iter::<u32>::new(accessor, data)?.collect()),
        _ => None,
    }
}
pub struct Model {
    pub(crate) nodes: Vec<Node>,
    /// Node indices, parents before children.
    pub(crate) order: Vec<usize>,
    pub(crate) skins: Vec<Skin>,
    pub(crate) meshes: Vec<Mesh>,
    pub(crate) bones: HashMap<String, usize>,
    pub(crate) springs: Vec<usize>,
    /// Where the weight of a spring joint lies, from the joint itself.
    pub(crate) tails: HashMap<usize, Vec3>,
    pub(crate) hip_height: f32,
    pub(crate) head_height: f32,
    /// Metres from the floor to the highest point of the rest pose.
    pub height: f32,
    pub(crate) style: Style,
}

pub(crate) struct Skeleton {
    pub nodes: Vec<Node>,
    pub order: Vec<usize>,
    pub bones: HashMap<String, usize>,
    pub hip_height: f32,
    pub head_height: f32,
}

/// Reads the nodes and checks the contract skeleton. Reports every problem at once.
pub(crate) fn read_skeleton(document: &gltf::Document) -> Result<Skeleton> {
    let mut nodes: Vec<Node> = document
        .nodes()
        .map(|n| {
            let (t, r, s) = n.transform().decomposed();
            Node {
                name: n.name().unwrap_or("").to_owned(),
                parent: None,
                rest: Local { t, r, s },
            }
        })
        .collect();
    for n in document.nodes() {
        for child in n.children() {
            nodes[child.index()].parent = Some(n.index());
        }
    }
    let mut order = Vec::with_capacity(nodes.len());
    let mut stack: Vec<usize> = (0..nodes.len())
        .filter(|&i| nodes[i].parent.is_none())
        .collect();
    while let Some(i) = stack.pop() {
        order.push(i);
        stack.extend(
            document
                .nodes()
                .nth(i)
                .unwrap()
                .children()
                .map(|c| c.index()),
        );
    }
    ensure!(order.len() == nodes.len(), "the node tree has a cycle");
    let mut bones = HashMap::new();
    let mut problems = vec![];
    for (i, node) in nodes.iter().enumerate() {
        if SKELETON.iter().any(|(name, _)| *name == node.name)
            && bones.insert(node.name.clone(), i).is_some()
        {
            problems.push(format!("joint {} appears twice", node.name));
        }
    }
    for (name, parent) in SKELETON {
        let Some(&i) = bones.get(name) else {
            problems.push(format!("missing joint {name}"));
            continue;
        };
        let found = nodes[i].parent.map_or("", |p| nodes[p].name.as_str());
        if !parent.is_empty() && found != parent {
            problems.push(format!("joint {name} must be a child of {parent}"));
        }
        if nodes[i].rest.r[3].abs() < 0.99999 {
            problems.push(format!("joint {name} must have an identity rest rotation"));
        }
    }
    if !problems.is_empty() {
        bail!("Invalid 3D character rig: {}", problems.join("; "));
    }
    let rest: Vec<Local> = nodes.iter().map(|n| n.rest).collect();
    let world = globals(&nodes, &order, &rest, &Mat4::IDENTITY);
    let hip_height = world[bones["hips"]].0[3][1] - world[bones["root"]].0[3][1];
    let head_height = world[bones["head"]].0[3][1];
    ensure!(
        hip_height > 0.,
        "Invalid 3D character rig: hips must be above the root"
    );
    Ok(Skeleton {
        nodes,
        order,
        bones,
        hip_height,
        head_height,
    })
}

pub(crate) fn globals(nodes: &[Node], order: &[usize], pose: &[Local], actor: &Mat4) -> Vec<Mat4> {
    let mut out = vec![Mat4::IDENTITY; nodes.len()];
    for &i in order {
        let parent = nodes[i].parent.map_or(*actor, |p| out[p]);
        out[i] = parent.mul(&Mat4::from_trs(pose[i].t, pose[i].r, pose[i].s));
    }
    out
}

fn ink_normals(position: &[Vec3], normal: &[Vec3]) -> Vec<Vec3> {
    let key = |p: &Vec3| p.map(|v| (v * 1e4).round() as i32);
    let mut sums: HashMap<[i32; 3], Vec3> = HashMap::new();
    for (p, n) in position.iter().zip(normal) {
        let sum = sums.entry(key(p)).or_insert([0.; 3]);
        *sum = add(*sum, *n);
    }
    position
        .iter()
        .map(|p| {
            let sum = sums[&key(p)];
            if length(sum) > 1e-6 {
                normalize(sum)
            } else {
                [0.; 3]
            }
        })
        .collect()
}

impl Model {
    /// Reads a self-contained character GLB.
    pub fn from_glb(bytes: &[u8]) -> Result<Self> {
        let gltf = gltf::Gltf::from_slice(bytes)?;
        let blob = gltf.blob.as_deref().context("the GLB has no binary data")?;
        let skeleton = read_skeleton(&gltf.document)?;
        let skins = gltf
            .skins()
            .map(|s| {
                let joints: Vec<usize> = s.joints().map(|j| j.index()).collect();
                let inverse_bind: Vec<Mat4> = s
                    .reader(|_| Some(blob))
                    .read_inverse_bind_matrices()
                    .map(|m| m.map(Mat4::from_cols).collect())
                    .unwrap_or_else(|| vec![Mat4::IDENTITY; joints.len()]);
                ensure!(
                    inverse_bind.len() == joints.len(),
                    "a skin has missing matrices"
                );
                Ok(Skin {
                    joints,
                    inverse_bind,
                })
            })
            .collect::<Result<Vec<_>>>()?;
        let mut meshes = vec![];
        for node in gltf.nodes() {
            let Some(mesh) = node.mesh() else { continue };
            let names: Vec<String> = mesh
                .extras()
                .as_ref()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(raw.get()).ok())
                .and_then(|v| serde_json::from_value(v["targetNames"].clone()).ok())
                .unwrap_or_default();
            for primitive in mesh.primitives() {
                if primitive.mode() != gltf::mesh::Mode::Triangles {
                    continue;
                }
                let reader = primitive.reader(|_| Some(blob));
                let position: Vec<Vec3> = reader
                    .read_positions()
                    .context("a mesh has no positions")?
                    .collect();
                let count = position.len();
                let normal: Vec<Vec3> = reader
                    .read_normals()
                    .context("a mesh has no normals")?
                    .collect();
                let material = primitive.material();
                let base = material.pbr_metallic_roughness().base_color_factor();
                let color = match reader.read_colors(0) {
                    Some(c) => c
                        .into_rgba_f32()
                        .map(|c| [c[0] * base[0], c[1] * base[1], c[2] * base[2]])
                        .collect(),
                    None => vec![[base[0], base[1], base[2]]; count],
                };
                let skin = node.skin().map(|s| s.index());
                let joints: Vec<[u16; 4]> = reader
                    .read_joints(0)
                    .map(|j| j.into_u16().collect())
                    .unwrap_or_default();
                let weights: Vec<[f32; 4]> = reader
                    .read_weights(0)
                    .map(|w| w.into_f32().collect())
                    .unwrap_or_default();
                let indices: Vec<u32> = reader
                    .read_indices()
                    .map(|i| i.into_u32().collect())
                    .unwrap_or_else(|| (0..count as u32).collect());
                let mut morphs = [None, None, None, None];
                for (target, name) in reader.read_morph_targets().zip(&names) {
                    if let (Some(slot), Some(moved)) =
                        (MORPHS.iter().position(|m| m == name), target.0)
                    {
                        morphs[slot] = Some(moved.collect::<Vec<Vec3>>());
                    }
                }
                let bound = skin.map_or(0, |s: usize| skins[s].joints.len());
                ensure!(
                    normal.len() == count
                        && color.len() == count
                        && indices.iter().all(|&i| (i as usize) < count)
                        && morphs.iter().flatten().all(|m| m.len() == count)
                        && (skin.is_none()
                            || joints.len() == count
                                && weights.len() == count
                                && joints.iter().flatten().all(|&j| (j as usize) < bound)),
                    "mesh {:?} has inconsistent data",
                    node.name()
                );
                let label = material.name().unwrap_or("");
                let flat = label.starts_with("flat_");
                let mut mesh = Mesh {
                    small: None,
                    node: node.index(),
                    skin,
                    ink: ink_normals(&position, &normal),
                    position,
                    normal,
                    color,
                    joints,
                    weights,
                    triangles: indices
                        .chunks_exact(3)
                        .map(|t| [t[0], t[1], t[2]])
                        .collect(),
                    morphs,
                    flat,
                    look: look(label),
                    outlined: !flat && !label.ends_with("_noline"),
                    two_sided: material.double_sided(),
                    prop: node
                        .name()
                        .and_then(|n| n.strip_prefix("prop_"))
                        .map(str::to_owned),
                };
                let fits = |list: &Vec<u32>| {
                    list.len() % 3 == 0 && list.iter().all(|&i| (i as usize) < count)
                };
                if let Some(list) = coarse(&gltf.document, &primitive, blob).filter(fits) {
                    let list: Vec<_> = list.chunks_exact(3).map(|t| [t[0], t[1], t[2]]).collect();
                    mesh.small = Some(Box::new(mesh.only(&list)));
                }
                meshes.push(mesh);
            }
        }
        ensure!(!meshes.is_empty(), "the model has no triangle meshes");
        let Skeleton {
            nodes,
            order,
            bones,
            hip_height,
            head_height,
        } = skeleton;
        let springs = order
            .iter()
            .copied()
            .filter(|&i| nodes[i].name.starts_with("spring_"))
            .collect();
        let mut model = Self {
            nodes,
            order,
            skins,
            meshes,
            bones,
            springs,
            tails: HashMap::new(),
            hip_height,
            head_height,
            height: 0.,
            style: style(&gltf.document),
        };
        model.tails = model.weigh();
        let world = globals(&model.nodes, &model.order, &model.rest(), &Mat4::IDENTITY);
        model.height = model
            .meshes
            .iter()
            .filter(|m| m.prop.is_none())
            .flat_map(|m| model.deform(m, &world, &[0.; 4], 0.).0)
            .fold(0., |top, p| top.max(p[1]));
        Ok(model)
    }

    /// The middle of the vertices that every spring joint carries. A pigtail tied high on
    /// the head still hangs down, and must swing from there.
    fn weigh(&self) -> HashMap<usize, Vec3> {
        let mut sums: HashMap<usize, (Vec3, f32)> = HashMap::new();
        for mesh in &self.meshes {
            let Some(skin) = mesh.skin.map(|s| &self.skins[s]) else {
                continue;
            };
            for (i, &p) in mesh.position.iter().enumerate() {
                for (&joint, &weight) in mesh.joints[i].iter().zip(&mesh.weights[i]) {
                    let node = skin.joints[joint as usize];
                    if weight > 0. && self.springs.contains(&node) {
                        let local = skin.inverse_bind[joint as usize].point(p);
                        let (sum, total) = sums.entry(node).or_default();
                        *sum = add(*sum, scale(local, weight));
                        *total += weight;
                    }
                }
            }
        }
        sums.into_iter()
            .map(|(node, (sum, total))| (node, scale(sum, 1. / total)))
            .collect()
    }
    pub(crate) fn rest(&self) -> Vec<Local> {
        self.nodes.iter().map(|n| n.rest).collect()
    }

    /// Posed positions, normals, and positions of the outline shell, which is pushed out
    /// by `swell` model units.
    pub(crate) fn deform(
        &self,
        mesh: &Mesh,
        world: &[Mat4],
        face: &[f32; 4],
        swell: f32,
    ) -> (Vec<Vec3>, Vec<Vec3>, Vec<Vec3>) {
        let count = mesh.position.len();
        let shell = if mesh.outlined && swell > 0. {
            count
        } else {
            0
        };
        let mut out = (
            Vec::with_capacity(count),
            Vec::with_capacity(count),
            Vec::with_capacity(shell),
        );
        let skin = mesh.skin.map(|s| &self.skins[s]);
        let bones: Vec<Mat4> = skin.map_or(vec![], |skin| {
            let pairs = skin.joints.iter().zip(&skin.inverse_bind);
            pairs
                .map(|(&joint, inverse)| world[joint].mul(inverse))
                .collect()
        });
        for i in 0..count {
            let mut p = mesh.position[i];
            for (weight, morph) in face.iter().zip(&mesh.morphs) {
                if let (true, Some(morph)) = (*weight > 0., morph) {
                    p = add(p, scale(morph[i], *weight));
                }
            }
            let mut m = world[mesh.node];
            if skin.is_some() {
                m = Mat4([[0.; 4]; 4]);
                for (&joint, &weight) in mesh.joints[i].iter().zip(&mesh.weights[i]) {
                    if weight > 0. {
                        for (column, from) in m.0.iter_mut().zip(&bones[joint as usize].0) {
                            for (v, f) in column.iter_mut().zip(from) {
                                *v += f * weight;
                            }
                        }
                    }
                }
            }
            out.0.push(m.point(p));
            out.1.push(normalize(m.dir(mesh.normal[i])));
            if shell > 0 {
                out.2.push(m.point(add(p, scale(mesh.ink[i], swell))));
            }
        }
        out
    }
}
