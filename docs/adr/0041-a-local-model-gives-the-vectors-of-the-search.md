# ADR 0041 — A local model gives the vectors of the search by meaning

**Status** Accepted · 30 November 2026

## Context

A research agent must find the passages of all stored documents that are near in meaning to a
sentence, also in documents that no node cites. The sources are in Russian, Ukrainian and English.
The search must cost nothing, and it adds no database service.

## Decision

**A free multilingual embedding model (BGE-M3) runs on the operator PC, through Ollama.** The
vectors stay in the database of record, with the pgvector extension. They are derived: a run of one
command builds them again, and the worker adds each new text. A search reads each vector, with no
vector index.

**The index holds each document with a readable text.** It holds only the head of a large table in
CSV or TSV form, because rows of numbers have little meaning and are most of the text. The command lists
these tables, and the documents with no readable text.

**A result is a lead.** The search writes nothing in the record, and a fact still needs a cited
passage through the proposal.

**A check measures the search.** A fixed sample of accepted facts asks whether the search finds a
cited document. When the search misses the bar, add a full-text search of the same passages before
a change of the model.

## Reason

A local model has no cost and sends no private text out. An exact search is correct with each
filter, and the number of passages is small enough for it.

## Cost

- Ollama must run on the PC for a build and for a search.
- A change of the model builds every vector again.
- A name or a number is a weak query for a search by meaning. An exact search of one document
  stays necessary.
- A row far in a large table is not found by meaning.
- The search reads every vector, so its time grows with the record.

## Follow-up: a search by words of the same passages

The known-link check missed the bar for names. The check counted a fact whose document holds no
vector, so it was corrected first. A test with no index then showed that a full-text rank of the
passages, fused with the vector rank, finds most of the cited documents that the meaning misses.

**Each passage has a second form, its words.** Migration 0109 adds one row for each window of
document_vector, with the same page and start. A door writes the rows from the text, and the index
command gives them to each document that has vectors and no words. The configuration is `russian`:
it stems a Latin word with the English rules.

**One search ranks both lists.** A name or a short phrase of up to six words also matches by its
exact words, as a phrase. The two lists fuse by reciprocal rank. A long sentence uses the meaning
only, because it holds no rare word to match.

**Two limits remain.** A name in another script finds no match by words, and a name that is a
common word finds too many. The cited text holds neither in a part of the misses, so an alias or a
transliteration is a later measure and the check shows when it is needed.
