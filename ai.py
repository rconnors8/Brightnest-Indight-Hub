# IMPORTANT:
# Before running this code, make sure these libraries are pip installed:
# pip install pandas numpy transformers torch sentence-transformers keybert openpyxl

import os
import pandas as pd
from transformers import pipeline
from sentence_transformers import SentenceTransformer, util
from keybert import KeyBERT

# ============================================================
# USER SETTINGS
# ============================================================

CUSTOMERS_FILE = "customers.csv"
SUPPORT_FILE = "support_tickets.csv"
SURVEY_FILE = "survey_responses.csv"
REVIEWS_FILE = "product_reviews.csv"

OUTPUT_EXCEL_FILE = "brightnest_ai_output.xlsx"

TOP_N_EXAMPLES = 3
TOP_N_THEMES = 5
TOP_N_KEYWORDS = 5
TOP_SEARCH_RESULTS = 5

MAX_TEXT_CHARS = 500
BATCH_SIZE = 32

INCLUDE_OVERALL_SUMMARY = True
SEARCH_QUERY = "customers complaining about product quality and damaged items"

THEME_DEFINITIONS = {
    "Shipping Delay": "The customer says the order arrived late, shipping was delayed, or delivery took too long.",
    "Damaged on Arrival": "The customer says the item arrived broken, scratched, cracked, or damaged.",
    "Product Quality": "The customer says the product feels cheap, low quality, or not durable.",
    "Wrong Item Received": "The customer says they received the wrong product or wrong version.",
    "Missing Parts": "The customer says the order or item was incomplete or missing components.",
    "Packaging Waste": "The customer complains about too much packaging, plastic, or waste.",
    "Website Usability": "The customer had trouble using the website, product page, or checkout.",
    "Customer Support Response": "The customer says support was slow, unhelpful, or took too long to respond.",
    "Sizing/Dimensions Mismatch": "The customer says the size or dimensions were unclear or different than expected.",
    "Price Concern": "The customer says the item is too expensive, overpriced, or not worth the price.",
    "Loved Design": "The customer praises the design, style, or appearance of the product.",
    "Loved Sustainability": "The customer praises the eco-friendly or sustainable aspects of the brand or product."
}

# ============================================================
# VALIDATION HELPERS
# ============================================================

def ensure_file_exists(file_path):
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"Missing file: {file_path}")

def load_csv_safe(file_path, required_columns):
    ensure_file_exists(file_path)

    try:
        df = pd.read_csv(file_path)
    except Exception as e:
        raise RuntimeError(f"Could not read {file_path}: {e}") from e

    missing_cols = [col for col in required_columns if col not in df.columns]
    if missing_cols:
        raise ValueError(f"{file_path} is missing required columns: {missing_cols}")

    return df

def safe_text(text):
    if pd.isna(text):
        return ""
    return str(text).strip()

def shorten_sheet_name(name, max_len=31):
    cleaned = str(name).replace("/", "-").replace("\\", "-").replace(":", "-")
    return cleaned[:max_len]

# ============================================================
# LOAD SOURCE FILES
# ============================================================

customers_df = load_csv_safe(CUSTOMERS_FILE, ["CustomerID"])
support_df = load_csv_safe(
    SUPPORT_FILE,
    ["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]
)
survey_df = load_csv_safe(
    SURVEY_FILE,
    ["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]
)
reviews_df = load_csv_safe(
    REVIEWS_FILE,
    ["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]
)

# ============================================================
# STANDARDIZE AND COMBINE FEEDBACK
# ============================================================

support_std = support_df[["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]].copy()
support_std["Source"] = "Support Ticket"

survey_std = survey_df[["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]].copy()
survey_std["Source"] = "Survey Response"

reviews_std = reviews_df[["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]].copy()
reviews_std["Source"] = "Product Review"

feedback_df = pd.concat([support_std, survey_std, reviews_std], ignore_index=True)

feedback_df["OriginalCommentText"] = feedback_df["CommentText"]
feedback_df["CommentText"] = feedback_df["CommentText"].apply(safe_text)
feedback_df["Date"] = pd.to_datetime(feedback_df["Date"], errors="coerce")
feedback_df["Channel"] = feedback_df["Channel"].fillna("Unknown").astype(str).str.strip()
feedback_df["ProductLine"] = feedback_df["ProductLine"].fillna("Unknown").astype(str).str.strip()
feedback_df["Source"] = feedback_df["Source"].fillna("Unknown").astype(str).str.strip()

# Keep track of empties instead of silently discarding them with no record.
feedback_df["IsEmptyComment"] = feedback_df["CommentText"] == ""
feedback_df["IsBadDate"] = feedback_df["Date"].isna()

data_quality_summary = pd.DataFrame(
    [
        {"Metric": "Total feedback rows before cleaning", "Value": len(feedback_df)},
        {"Metric": "Rows with empty comments", "Value": int(feedback_df["IsEmptyComment"].sum())},
        {"Metric": "Rows with unreadable dates", "Value": int(feedback_df["IsBadDate"].sum())},
    ]
)

# AI will only run on usable rows, but the discarded-row counts are preserved above.
usable_feedback_df = feedback_df[
    (~feedback_df["IsEmptyComment"]) & (~feedback_df["IsBadDate"])
].copy()

if usable_feedback_df.empty:
    raise ValueError("No usable customer feedback rows were found after cleaning.")

usable_feedback_df["Month"] = usable_feedback_df["Date"].dt.to_period("M").astype(str)

# ============================================================
# LOAD AI MODELS
# ============================================================

print("Loading AI models...")

sentiment_model = pipeline(
    "sentiment-analysis",
    model="distilbert/distilbert-base-uncased-finetuned-sst-2-english"
)

embedding_model = SentenceTransformer("sentence-transformers/all-mpnet-base-v2")
keyword_model = KeyBERT(model=embedding_model)

theme_names = list(THEME_DEFINITIONS.keys())
theme_texts = list(THEME_DEFINITIONS.values())
theme_embeddings = embedding_model.encode(theme_texts, convert_to_tensor=True)

# ============================================================
# AI FUNCTIONS
# ============================================================

def predict_sentiment_batch(texts):
    cleaned = []
    for text in texts:
        t = safe_text(text)[:MAX_TEXT_CHARS]
        cleaned.append(t)

    # Let errors surface so they can be fixed.
    results = sentiment_model(cleaned, batch_size=BATCH_SIZE)

    labels = []
    for result in results:
        label = str(result["label"]).upper()
        if "POS" in label:
            labels.append("Positive")
        elif "NEG" in label:
            labels.append("Negative")
        else:
            labels.append(label.title())
    return labels

def predict_theme_batch(texts):
    cleaned = []
    for text in texts:
        t = safe_text(text)[:MAX_TEXT_CHARS]
        cleaned.append(t)

    # Let errors surface so they can be fixed.
    text_embeddings = embedding_model.encode(cleaned, convert_to_tensor=True)
    similarities = util.cos_sim(text_embeddings, theme_embeddings)

    predicted = []
    for i in range(len(cleaned)):
        best_idx = int(similarities[i].argmax())
        predicted.append(theme_names[best_idx])

    return predicted

def extract_keywords_for_group(texts, top_n=5):
    joined_text = " ".join([safe_text(t) for t in texts if safe_text(t) != ""]).strip()
    if not joined_text:
        return []

    keywords = keyword_model.extract_keywords(
        joined_text,
        keyphrase_ngram_range=(1, 2),
        stop_words="english",
        top_n=top_n
    )
    return [kw for kw, _score in keywords]

def semantic_search(query, comments, top_n=5):
    clean_comments = [safe_text(c)[:MAX_TEXT_CHARS] for c in comments]
    clean_comments = [c for c in clean_comments if c != ""]

    if not query.strip():
        raise ValueError("SEARCH_QUERY is empty.")
    if not clean_comments:
        raise ValueError("No comments available for semantic search.")

    query_embedding = embedding_model.encode(query, convert_to_tensor=True)
    comment_embeddings = embedding_model.encode(clean_comments, convert_to_tensor=True)
    similarities = util.cos_sim(query_embedding, comment_embeddings)[0]

    top_indices = similarities.argsort(descending=True)[:top_n]
    results = []
    for idx in top_indices:
        idx_int = int(idx)
        results.append({
            "Query": query,
            "Rank": len(results) + 1,
            "CommentText": clean_comments[idx_int],
            "SimilarityScore": float(similarities[idx_int])
        })
    return pd.DataFrame(results)

# ============================================================
# RUN AI
# ============================================================

print("Analyzing customer feedback with AI...")

all_comments = usable_feedback_df["CommentText"].tolist()
usable_feedback_df["PredictedSentiment"] = predict_sentiment_batch(all_comments)
usable_feedback_df["PredictedTheme"] = predict_theme_batch(all_comments)

# ============================================================
# SUMMARY TABLES
# ============================================================

sentiment_counts = usable_feedback_df["PredictedSentiment"].value_counts().rename_axis("PredictedSentiment").reset_index(name="Count")

top_themes_overall = (
    usable_feedback_df["PredictedTheme"]
    .value_counts()
    .rename_axis("Theme")
    .reset_index(name="Count")
)

negative_df = usable_feedback_df[usable_feedback_df["PredictedSentiment"] == "Negative"].copy()

top_negative_themes = (
    negative_df["PredictedTheme"]
    .value_counts()
    .rename_axis("Theme")
    .reset_index(name="Count")
)

monthly_negative = (
    negative_df.groupby(["Month", "PredictedTheme"])
    .size()
    .reset_index(name="Count")
    .sort_values(["Month", "Count"], ascending=[True, False])
)

channel_negative = (
    negative_df.groupby(["Channel", "PredictedTheme"])
    .size()
    .reset_index(name="Count")
    .sort_values(["Channel", "Count"], ascending=[True, False])
)

review_only_df = usable_feedback_df[usable_feedback_df["Source"] == "Product Review"].copy()

negative_review_counts_by_product = (
    review_only_df[review_only_df["PredictedSentiment"] == "Negative"]
    .groupby("ProductLine")
    .size()
    .rename("NegativeReviewCount")
    .reset_index()
    .sort_values("NegativeReviewCount", ascending=False)
)

# Product summary table
product_summary_rows = []
product_examples_rows = []
product_keywords_rows = []

for product in sorted(review_only_df["ProductLine"].dropna().unique().tolist()):
    product_df = review_only_df[review_only_df["ProductLine"] == product].copy()
    negative_product_df = product_df[product_df["PredictedSentiment"] == "Negative"].copy()
    positive_product_df = product_df[product_df["PredictedSentiment"] == "Positive"].copy()

    sentiment_counts_product = product_df["PredictedSentiment"].value_counts()

    top_negative_product_themes = (
        negative_product_df["PredictedTheme"]
        .value_counts()
        .head(TOP_N_THEMES)
    )

    top_positive_product_themes = (
        positive_product_df["PredictedTheme"]
        .value_counts()
        .head(TOP_N_THEMES)
    )

    keywords = extract_keywords_for_group(product_df["CommentText"].tolist(), top_n=TOP_N_KEYWORDS)

    product_summary_rows.append({
        "ProductLine": product,
        "TotalReviewsAnalyzed": len(product_df),
        "NegativeReviews": int(sentiment_counts_product.get("Negative", 0)),
        "PositiveReviews": int(sentiment_counts_product.get("Positive", 0)),
        "NeutralReviews": int(sentiment_counts_product.get("Neutral", 0)),
        "TopComplaint1": top_negative_product_themes.index[0] if len(top_negative_product_themes) > 0 else "",
        "TopComplaint1Count": int(top_negative_product_themes.iloc[0]) if len(top_negative_product_themes) > 0 else 0,
        "TopComplaint2": top_negative_product_themes.index[1] if len(top_negative_product_themes) > 1 else "",
        "TopComplaint2Count": int(top_negative_product_themes.iloc[1]) if len(top_negative_product_themes) > 1 else 0,
        "TopPraise1": top_positive_product_themes.index[0] if len(top_positive_product_themes) > 0 else "",
        "TopPraise1Count": int(top_positive_product_themes.iloc[0]) if len(top_positive_product_themes) > 0 else 0,
        "TopPraise2": top_positive_product_themes.index[1] if len(top_positive_product_themes) > 1 else "",
        "TopPraise2Count": int(top_positive_product_themes.iloc[1]) if len(top_positive_product_themes) > 1 else 0,
    })

    for rank, keyword in enumerate(keywords, start=1):
        product_keywords_rows.append({
            "ProductLine": product,
            "KeywordRank": rank,
            "Keyword": keyword
        })

    for rank, comment in enumerate(negative_product_df["CommentText"].head(TOP_N_EXAMPLES).tolist(), start=1):
        product_examples_rows.append({
            "ProductLine": product,
            "ExampleType": "Negative",
            "Rank": rank,
            "CommentText": comment
        })

    for rank, comment in enumerate(positive_product_df["CommentText"].head(TOP_N_EXAMPLES).tolist(), start=1):
        product_examples_rows.append({
            "ProductLine": product,
            "ExampleType": "Positive",
            "Rank": rank,
            "CommentText": comment
        })

product_summary_df = pd.DataFrame(product_summary_rows)
product_keywords_df = pd.DataFrame(product_keywords_rows)
product_examples_df = pd.DataFrame(product_examples_rows)

semantic_search_df = semantic_search(
    SEARCH_QUERY,
    usable_feedback_df["CommentText"].tolist(),
    top_n=TOP_SEARCH_RESULTS
)

run_summary_df = pd.DataFrame([
    {"Metric": "Customers loaded", "Value": len(customers_df)},
    {"Metric": "Support tickets loaded", "Value": len(support_df)},
    {"Metric": "Survey responses loaded", "Value": len(survey_df)},
    {"Metric": "Product reviews loaded", "Value": len(reviews_df)},
    {"Metric": "Usable feedback rows analyzed", "Value": len(usable_feedback_df)},
])

# ============================================================
# TERMINAL OUTPUT
# ============================================================

print("\nBRIGHTNEST HOME - AI CUSTOMER INSIGHT SUMMARY")
print("=" * 50)
print(f"Customers loaded: {len(customers_df)}")
print(f"Usable feedback rows analyzed: {len(usable_feedback_df)}")
print(f"Rows with empty comments: {int(feedback_df['IsEmptyComment'].sum())}")
print(f"Rows with unreadable dates: {int(feedback_df['IsBadDate'].sum())}")

if INCLUDE_OVERALL_SUMMARY:
    print("\nTop themes overall:")
    print(top_themes_overall.head(5).to_string(index=False))

print("\nTop product lines with negative reviews:")
print(negative_review_counts_by_product.head(5).to_string(index=False))

print(f"\nWriting workbook: {OUTPUT_EXCEL_FILE}")

# ============================================================
# EXCEL OUTPUT
# ============================================================

with pd.ExcelWriter(OUTPUT_EXCEL_FILE, engine="openpyxl") as writer:
    run_summary_df.to_excel(writer, sheet_name="Run Summary", index=False)
    data_quality_summary.to_excel(writer, sheet_name="Data Quality", index=False)
    sentiment_counts.to_excel(writer, sheet_name="Sentiment Counts", index=False)
    top_themes_overall.to_excel(writer, sheet_name="Top Themes Overall", index=False)
    top_negative_themes.to_excel(writer, sheet_name="Top Negative Themes", index=False)
    monthly_negative.to_excel(writer, sheet_name="Monthly Negative", index=False)
    channel_negative.to_excel(writer, sheet_name="Channel Negative", index=False)
    negative_review_counts_by_product.to_excel(writer, sheet_name="Neg Reviews by Product", index=False)
    product_summary_df.to_excel(writer, sheet_name="Product Summary", index=False)
    product_keywords_df.to_excel(writer, sheet_name="Product Keywords", index=False)
    product_examples_df.to_excel(writer, sheet_name="Product Examples", index=False)
    semantic_search_df.to_excel(writer, sheet_name="Semantic Search", index=False)

    # Optional raw scored output for users who want to pivot/filter themselves
    export_cols = [
        "CustomerID", "Date", "Month", "Channel", "ProductLine", "Source",
        "CommentText", "PredictedSentiment", "PredictedTheme"
    ]
    usable_feedback_df[export_cols].to_excel(writer, sheet_name="Scored Feedback", index=False)

print("Done.")