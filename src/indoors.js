/** The rooms near the eye where no snow falls: { at: middle, axis: which way its u points from above, half: [u, up, v] }. His own cabin first, then the halls of the lifts. */
export function rooms(eye, own, halls, most = 2) {
  const list = own ? [own] : [];
  for (const h of halls) {
    if (list.length >= most) break;
    const u = (h.ua + h.ub) / 2,
      [x, z] = h.place(u, (h.rear + h.far) / 2);
    if (Math.hypot(x - eye.x, z - eye.z) > 70) continue;
    list.push({ at: [x, (h.floor + h.ceil) / 2, z], axis: h.side, half: [(h.ub - h.ua) / 2, (h.ceil - h.floor) / 2 + 0.3, (h.far - h.rear) / 2] });
  }
  return list;
}
/** The same for him now. ride: the lift he is in. */
export function indoors(eye, ride, halls = []) {
  let own = null;
  if (ride?.room && ride.matrix) {
    const k = ride.room,
      m = ride.matrix.elements;
    own = { at: [m[12], m[13] + (k.floor + k.ceiling) / 2, m[14]], axis: [m[0], m[2]], half: [k.w, (k.ceiling - k.floor) / 2 + 0.1, k.l] };
  }
  return rooms(eye, own, halls);
}
