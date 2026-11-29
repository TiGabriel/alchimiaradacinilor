import { describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { settingDefaults } from "@/validation/settings";
import { setPersonalizationConsent } from "@/services/consent/consent";
import {
  claimAnonymousResults,
  getQuizResultForViewer,
  QuizError,
  submitQuiz,
} from "@/services/quiz/quiz";
import { recommendProducts } from "@/services/recommendation";
import { toggleUserWishlist } from "@/services/wishlist/wishlist";

import { makeProduct, makeUser, meta } from "./helpers";

async function setupQuiz() {
  const seara = await db.need.create({ data: { slug: "seara", name: "Seară" } });
  const energie = await db.need.create({ data: { slug: "energie", name: "Energie" } });
  const floral = await db.aromaProfile.create({ data: { slug: "floral", name: "Floral" } });

  const lavender = await makeProduct({ slug: "lavender" });
  const lemon = await makeProduct({ slug: "lemon" });
  const kit = await makeProduct({ slug: "kit", productType: "KIT" });
  await db.productNeed.createMany({
    data: [
      { productId: lavender.id, needId: seara.id, relevance: 3 },
      { productId: kit.id, needId: seara.id, relevance: 2 },
      { productId: lemon.id, needId: energie.id, relevance: 3 },
    ],
  });
  await db.productAromaProfile.create({
    data: { productId: lavender.id, aromaProfileId: floral.id, intensity: 5 },
  });

  const quiz = await db.quiz.create({ data: { slug: "quiz-aromatic", title: "Quiz" } });
  const q1 = await db.quizQuestion.create({
    data: {
      quizId: quiz.id,
      key: "cauti",
      text: "Ce cauți?",
      type: "MULTIPLE_CHOICE",
      required: true,
      position: 0,
    },
  });
  const q2 = await db.quizQuestion.create({
    data: {
      quizId: quiz.id,
      key: "cate-produse",
      text: "Cu câte produse vrei să începi?",
      type: "SINGLE_CHOICE",
      required: false,
      position: 1,
    },
  });
  const aSeara = await db.quizAnswer.create({
    data: {
      questionId: q1.id,
      key: "seara",
      text: "Somn / seară",
      needs: { create: { needId: seara.id, weight: 3 } },
    },
  });
  const aFloral = await db.quizAnswer.create({
    data: {
      questionId: q1.id,
      key: "floral",
      text: "Floral",
      aromaProfiles: { create: { aromaProfileId: floral.id, weight: 2 } },
    },
  });
  const aEnergie = await db.quizAnswer.create({
    data: {
      questionId: q1.id,
      key: "energie",
      text: "Energie",
      needs: { create: { needId: energie.id, weight: 3 } },
    },
  });
  const aFuller = await db.quizAnswer.create({
    data: {
      questionId: q2.id,
      key: "set-complet",
      text: "Vreau un set mai complet",
      productTypes: { create: { productType: "KIT", weight: 5 } },
    },
  });
  const aAny = await db.quizAnswer.create({
    data: { questionId: q2.id, key: "nu-conteaza", text: "Nu contează" },
  });
  return {
    products: { lavender, lemon, kit },
    answers: { aSeara, aFloral, aEnergie, aFuller, aAny },
  };
}

describe("quiz submission", () => {
  it("saves the result for a signed-in user with ranked products and explanations", async () => {
    const { products, answers } = await setupQuiz();
    const user = await makeUser();
    const { resultId } = await submitQuiz({
      answerIds: [answers.aSeara.id, answers.aFloral.id],
      userId: user.id,
    });

    const saved = await db.quizResult.findUniqueOrThrow({
      where: { id: resultId },
      include: { answers: true, products: { orderBy: { rank: "asc" } } },
    });
    expect(saved.userId).toBe(user.id);
    expect(saved.answers).toHaveLength(2);
    expect(saved.products.map((p) => p.productId)).toEqual([products.lavender.id, products.kit.id]);
    expect(saved.products[0]).toMatchObject({
      rank: 1,
      reason: "Recomandat pentru că ai ales: Seară + Floral.",
    });
    expect(saved.products[0]!.score).toBeGreaterThan(saved.products[1]!.score);

    const view = await getQuizResultForViewer(resultId, { userId: user.id, anonymousId: null });
    expect(view?.saved).toBe(true);
    expect(view?.answers).toEqual(["Somn / seară", "Floral"]);
  });

  it("lets how many products to start with steer the product type", async () => {
    const { products, answers } = await setupQuiz();
    // Pin the multipliers so the arithmetic below does not depend on defaults.
    await db.siteSetting.create({
      data: {
        key: "recommendation",
        value: { ...settingDefaults.recommendation, need: 2, productType: 1.5 },
      },
    });
    const anonymousId = "anon-123456789012345678";
    const noPreference = await submitQuiz({
      answerIds: [answers.aSeara.id, answers.aAny.id],
      anonymousId,
    });
    const fuller = await submitQuiz({
      answerIds: [answers.aSeara.id, answers.aFuller.id],
      anonymousId,
    });
    const score = async (resultId: string) =>
      (
        await db.quizResultProduct.findFirstOrThrow({
          where: { resultId, productId: products.kit.id },
        })
      ).score;

    // Seară on the kit: 3 × 2 × 2 = 12; a fuller set adds KIT 5 × 1.5 = 7.5 and passes lavender (18).
    expect(await score(noPreference.resultId)).toBe(1200);
    expect(await score(fuller.resultId)).toBe(1950);
    const ranked = await db.quizResultProduct.findMany({
      where: { resultId: fuller.resultId },
      orderBy: { rank: "asc" },
    });
    expect(ranked.map((p) => p.productId)).toEqual([products.kit.id, products.lavender.id]);
  });

  it("rejects unknown answers and missing required questions", async () => {
    const { answers } = await setupQuiz();
    await expect(submitQuiz({ answerIds: [answers.aFuller.id] })).rejects.toBeInstanceOf(QuizError);
    await expect(
      submitQuiz({ answerIds: ["01900000-0000-7000-8000-000000000000"] }),
    ).rejects.toBeInstanceOf(QuizError);
    await expect(
      submitQuiz({ answerIds: [answers.aSeara.id, answers.aFuller.id, answers.aAny.id] }),
    ).rejects.toThrow(/un singur răspuns/);
  });

  it("shows a guest result only to its owner and claims it after sign-in", async () => {
    const { answers } = await setupQuiz();
    const anonymousId = "anon-abcdefghijklmnopqrstu";
    const { resultId } = await submitQuiz({ answerIds: [answers.aEnergie.id], anonymousId });

    expect(await getQuizResultForViewer(resultId, { userId: null, anonymousId })).not.toBeNull();
    expect(
      await getQuizResultForViewer(resultId, {
        userId: null,
        anonymousId: "someone-else-000000000",
      }),
    ).toBeNull();

    const user = await makeUser();
    expect(await claimAnonymousResults(anonymousId, user.id)).toBe(1);
    const view = await getQuizResultForViewer(resultId, { userId: user.id, anonymousId: null });
    expect(view?.saved).toBe(true);
    expect(await getQuizResultForViewer(resultId, { userId: null, anonymousId })).toBeNull();
  });
});

describe("personal context requires consent", () => {
  it("uses the wishlist only after PERSONALIZATION consent", async () => {
    const { products } = await setupQuiz();
    const user = await makeUser();
    await toggleUserWishlist(user.id, products.kit.id);
    const criteria = {
      signals: [{ kind: "need" as const, key: "seara", label: "Seară", weight: 1 }],
    };

    const without = await recommendProducts(criteria, { limit: 5, userId: user.id });
    expect(without.every((r) => !r.explanation.includes("salvate"))).toBe(true);

    await setPersonalizationConsent(user.id, true, meta);
    const withConsent = await recommendProducts(criteria, { limit: 5, userId: user.id });
    const kit = withConsent.find((r) => r.product.id === products.kit.id);
    expect(kit?.explanation).toContain("produsele tale salvate");
  });
});
