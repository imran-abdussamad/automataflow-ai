import { Injectable } from '@nestjs/common';

export interface KnowledgeDocument {
  id: string;
  organisationId: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
}

@Injectable()
export class KnowledgeBaseService {
  // Development-only in-memory store. Replace with PostgreSQL before deployment.
  private readonly documents: KnowledgeDocument[] = [];

  addDocument(input: Omit<KnowledgeDocument, 'id' | 'createdAt'>): KnowledgeDocument {
    const document: KnowledgeDocument = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.documents.push(document);
    return document;
  }

  listDocuments(organisationId: string): KnowledgeDocument[] {
    return this.documents.filter((doc) => doc.organisationId === organisationId);
  }

  search(organisationId: string, query: string, limit = 5): KnowledgeDocument[] {
    const terms = query.toLowerCase().split(/\\W+/).filter((term) => term.length > 2);
    if (terms.length === 0) return [];

    return this.documents
      .filter((doc) => doc.organisationId === organisationId)
      .map((doc) => {
        const haystack = [doc.title, doc.content, ...doc.tags].join(' ').toLowerCase();
        const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
        return { doc, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item) => item.doc);
  }
}
