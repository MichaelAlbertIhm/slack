//! Secondary motion for hair, ears and tails: each joint swings like a damped
//! pendulum around its rest direction. A port of `world3d/engine/springs.ts`.
use crate::model::{Local, Model};
use avatar3d::{Mat4, Quat, Vec3, add, dot, length, normalize, quat_normalize, scale, sub};

const STIFFNESS: f32 = 180.;
const DRAG: f32 = 9.;
const GRAVITY: f32 = -2.2;
const MAX_ANGLE: f32 = 0.9;
const STEP: f32 = 1. / 60.;

struct Spring {
    node: usize,
    axis: Vec3,
    length: f32,
    tail: Vec3,
    velocity: Vec3,
}
pub(crate) struct Springs {
    springs: Vec<Spring>,
    settled: bool,
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
/// Shortest rotation between two unit vectors that are not opposite.
fn between(from: Vec3, to: Vec3) -> Quat {
    let c = cross(from, to);
    quat_normalize([c[0], c[1], c[2], 1. + dot(from, to)])
}

impl Springs {
    pub fn new(model: &Model) -> Self {
        let springs = model
            .springs
            .iter()
            .map(|&node| {
                let child = model.springs.iter().copied().find(|&c| {
                    model.nodes[c].parent == Some(node) && length(model.nodes[c].rest.t) > 1e-4
                });
                // A chain end has no child to aim at: it points to the middle of what it carries.
                let mut axis = match (child, model.tails.get(&node)) {
                    (None, Some(&tail)) => tail,
                    _ => model.nodes[child.unwrap_or(node)].rest.t,
                };
                if length(axis) < 1e-4 {
                    axis = [0., -0.1, 0.];
                }
                Spring {
                    node,
                    axis: normalize(axis),
                    length: length(axis),
                    tail: [0.; 3],
                    velocity: [0.; 3],
                }
            })
            .collect();
        Self {
            springs,
            settled: false,
        }
    }
    /// Forget the motion so far, for example after an actor was moved to another place.
    pub fn reset(&mut self) {
        self.settled = false;
    }
    /// Turns the spring joints in `pose` and brings `world` up to date.
    pub fn update(&mut self, model: &Model, pose: &mut [Local], world: &mut [Mat4], seconds: f32) {
        let steps = (seconds / STEP).ceil().clamp(1., 6.) as usize;
        let step = seconds.min(0.1) / steps as f32;
        for spring in &mut self.springs {
            let node = spring.node;
            let Some(parent) = model.nodes[node].parent.map(|p| world[p]) else {
                continue;
            };
            let size = length(parent.dir([0., 1., 0.]));
            let head = parent.point(pose[node].t);
            let rest = normalize(parent.dir(spring.axis));
            let reach = spring.length * size;
            if !self.settled {
                spring.tail = add(head, scale(rest, reach));
                spring.velocity = [0.; 3];
            } else if step > 0. {
                for _ in 0..steps {
                    let before = spring.tail;
                    let pull = sub(add(head, scale(rest, reach)), spring.tail);
                    let mut v = scale(spring.velocity, (-DRAG * step).exp());
                    v = add(v, scale(pull, STIFFNESS * step));
                    v[1] += GRAVITY * step;
                    let mut direction = normalize(sub(add(spring.tail, scale(v, step)), head));
                    let angle = dot(direction, rest).clamp(-1., 1.).acos();
                    if angle > MAX_ANGLE {
                        // Slide back along the arc to the widest allowed angle.
                        let side = sub(direction, scale(rest, dot(direction, rest)));
                        if length(side) > 1e-6 {
                            let side = scale(normalize(side), MAX_ANGLE.sin());
                            direction = add(scale(rest, MAX_ANGLE.cos()), side);
                        } else {
                            direction = rest;
                        }
                    }
                    spring.tail = add(head, scale(direction, reach));
                    spring.velocity = scale(sub(spring.tail, before), 1. / step);
                }
            }
            let direction = normalize(sub(spring.tail, head));
            // The parent matrix is a rotation times a uniform size, so its transpose undoes the turn.
            let columns = [[1., 0., 0.], [0., 1., 0.], [0., 0., 1.]].map(|a| parent.dir(a));
            let local = normalize(columns.map(|c| dot(c, direction)));
            pose[node].r = between(spring.axis, local);
            world[node] = parent.mul(&Mat4::from_trs(pose[node].t, pose[node].r, pose[node].s));
        }
        self.settled = true;
    }
}
