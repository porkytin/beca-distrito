import {
  ROLES,
  type Applicant,
  type RankedApplicant,
  type RankingResult,
} from './types';

/**
 * Ordenamiento del ranking:
 *
 * 1. Tramo RSH ascendente (un valor menor representa mayor
 *    vulnerabilidad socioeconómica). Quienes comparten tramo se
 *    consideran empatados en este criterio.
 * 2. A igual tramo: cargo vigente, en el orden de ROLES.
 * 3. A igual tramo y cargo: menor ratio Nivel Medio / NNJ del Grupo.
 *    Si la diferencia con el ratio anterior es menor al umbral, se
 *    mantiene el empate técnico y ambas personas reciben el mismo monto.
 *
 * El campo `rsh` de cada postulante corresponde al tramo asignado por el
 * Registro Social de Hogares, indicado por su valor de corte.
 */
export function buildRanking(
  applicants: Applicant[],
  minRatioDiff: number,
): RankingResult {
  if (applicants.length === 0) {
    return { ranked: [] };
  }

  const ratioThreshold = Math.max(minRatioDiff, 1e-9);

  // Agrupa solo por el tramo RSH informado en el certificado: los valores
  // iguales comparten tramo y se desempatan por los criterios siguientes.
  const byTramo = new Map<number, Applicant[]>();
  for (const applicant of applicants) {
    const members = byTramo.get(applicant.rsh) ?? [];
    members.push(applicant);
    byTramo.set(applicant.rsh, members);
  }

  const ordered: RankedApplicant[] = [];

  for (const tramo of [...byTramo.keys()].sort((a, b) => a - b)) {
    const members = byTramo.get(tramo) ?? [];

    for (const role of ROLES) {
      const sameRole = members
        .filter((applicant) => applicant.role === role)
        .sort(
          (a, b) =>
            a.groupRatio - b.groupRatio || a.id.localeCompare(b.id),
        );

      let cluster: Applicant[] = [];
      let clusterIndex = 0;

      const flush = () => {
        if (cluster.length === 0) return;
        const tieId =
          cluster.length > 1
            ? `tie-${tramo}-${role}-${clusterIndex}`
            : null;

        if (tieId) {
          // Dentro de un empate técnico el orden es solo posicional.
          cluster.sort((a, b) => a.id.localeCompare(b.id));
        }

        for (const applicant of cluster) {
          ordered.push({
            applicant,
            position: 0,
            tieId,
            tieSize: cluster.length,
          });
        }
        cluster = [];
        clusterIndex += 1;
      };

      for (const member of sameRole) {
        if (cluster.length === 0) {
          cluster = [member];
          continue;
        }
        const previous = cluster[cluster.length - 1];
        if (member.groupRatio - previous.groupRatio < ratioThreshold) {
          cluster.push(member);
        } else {
          flush();
          cluster = [member];
        }
      }
      flush();
    }
  }

  const ranked = ordered.map((item, index) => ({
    ...item,
    position: index + 1,
  }));

  return { ranked };
}
