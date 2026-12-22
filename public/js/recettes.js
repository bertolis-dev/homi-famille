// Quelques recettes simples du quotidien, pour ne pas commencer avec une page vide.
const r = (title, minutes, ingredients, steps) => ({ title, minutes, servings: 4, ingredients: ingredients.join('\n'), steps: steps.join('\n') });
export const IDEAS = [
  r('Gratin de pâtes au jambon', 35, ['400 g pâtes', '4 tranches jambon', '20 cl crème', '100 g fromage râpé'], ['Cuire les pâtes deux minutes de moins qu’indiqué.', 'Mélanger avec la crème et le jambon coupé.', 'Couvrir de fromage et gratiner 15 minutes à 200 °C.']),
  r('Soupe de légumes', 40, ['4 carottes', '3 pommes de terre', '2 poireaux', '1 oignon'], ['Couper les légumes en morceaux.', 'Couvrir d’eau salée et cuire 25 minutes.', 'Mixer et servir avec du pain.']),
  r('Omelette et salade', 15, ['8 œufs', '1 salade', '100 g fromage râpé'], ['Battre les œufs avec le fromage, saler, poivrer.', 'Cuire à feu moyen dans un peu de beurre.', 'Servir avec la salade.']),
  r('Poulet rôti et pommes de terre', 80, ['1 poulet', '1 kg pommes de terre', '1 oignon', '1 citron'], ['Placer le poulet dans un plat, le citron à l’intérieur.', 'Disposer autour les pommes de terre et l’oignon, huiler, saler.', 'Cuire environ 1 h 10 à 200 °C, en arrosant deux fois.']),
  r('Lentilles et carottes', 40, ['300 g lentilles vertes', '3 carottes', '1 oignon'], ['Faire revenir l’oignon et les carottes en dés.', 'Ajouter les lentilles et trois fois leur volume d’eau.', 'Cuire 25 à 30 minutes, saler à la fin.']),
  r('Riz sauté aux légumes', 25, ['300 g riz', '3 œufs', '2 carottes', '200 g petits pois'], ['Cuire le riz et le laisser refroidir.', 'Faire sauter les légumes, puis ajouter les œufs battus.', 'Ajouter le riz et mélanger à feu vif.']),
  r('Saumon au four et haricots verts', 25, ['4 pavés saumon', '600 g haricots verts', '1 citron'], ['Cuire les haricots 10 minutes à l’eau salée.', 'Cuire le saumon 12 minutes à 200 °C avec un filet d’huile.', 'Servir avec le citron.']),
  r('Pizza maison', 30, ['1 pâte à pizza', '200 g sauce tomate', '1 mozzarella', '4 tranches jambon'], ['Étaler la pâte et la sauce.', 'Ajouter le jambon et la mozzarella.', 'Cuire 12 à 15 minutes à 230 °C.']),
  r('Purée et steaks hachés', 30, ['1 kg pommes de terre', '4 steaks hachés', '20 cl lait', '50 g beurre'], ['Cuire les pommes de terre 20 minutes et les écraser.', 'Ajouter le lait chaud et le beurre.', 'Cuire les steaks à cœur et servir.']),
  r('Croque-monsieur au four', 20, ['8 tranches pain de mie', '4 tranches jambon', '150 g fromage râpé', '20 cl crème'], ['Monter les croque-monsieur avec le jambon et la moitié du fromage.', 'Étaler la crème et le reste du fromage dessus.', 'Cuire 12 minutes à 200 °C.']),
];
