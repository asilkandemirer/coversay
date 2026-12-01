export const normalize = value => value.toLocaleLowerCase('tr').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').replaceAll('ı', 'i');

export function findReferences(covers, direction, genre, brief) {
  const topic = normalize(brief);
  return covers.map(cover => {
    const matchingTags = cover.tags.filter(tag => direction.tags.includes(tag));
    const topicMatches = cover.tags.filter(tag => topic.includes(normalize(tag)));
    const sameGenre = cover.genre === genre;
    return {cover, matchingTags, score: matchingTags.length * 3 + Number(sameGenre) * 2 + topicMatches.length};
  }).filter(item => item.matchingTags.length && item.cover.view !== 'product_photo')
    .sort((first, second) => second.score - first.score).slice(0, 3);
}
