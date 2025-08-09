import axios, { AxiosInstance } from "axios";
import * as dotenv from "dotenv";

dotenv.config();

export interface TrelloCard {
  id: string;
  name: string;
  desc: string;
  url: string;
  shortUrl: string;
  pos: number;
  dateLastActivity: string;
  idBoard: string;
  idList: string;
  idMembers: string[];
  labels: Array<{
    id: string;
    name: string;
    color: string;
  }>;
  due: string | null;
  dueComplete: boolean;
  closed: boolean;
}

export interface TrelloComment {
  id: string;
  type: string;
  date: string;
  data: {
    text: string;
  };
  memberCreator: {
    id: string;
    fullName: string;
    username: string;
  };
}

export interface TrelloBoardCards {
  id: string;
  name: string;
  cards: TrelloCard[];
}

export class TrelloClient {
  private client: AxiosInstance;
  private apiKey: string;
  private token: string;
  private baseUrl = "https://api.trello.com/1";

  constructor() {
    this.apiKey = process.env.TRELLO_API_KEY || "";
    this.token = process.env.TRELLO_TOKEN || "";

    if (!this.apiKey || !this.token) {
      throw new Error(
        "TRELLO_API_KEY and TRELLO_TOKEN environment variables are required"
      );
    }

    this.client = axios.create({
      baseURL: this.baseUrl,
      params: {
        key: this.apiKey,
        token: this.token,
      },
    });
  }

  async getBoardCards(boardId: string): Promise<TrelloCard[]> {
    try {
      const response = await this.client.get(`/boards/${boardId}/cards`, {
        params: {
          fields: "id,name,desc,url,shortUrl,pos,dateLastActivity,idBoard,idList,idMembers,labels,due,dueComplete,closed",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get board cards: ${error}`);
    }
  }

  async getCardDetails(cardId: string): Promise<TrelloCard> {
    try {
      const response = await this.client.get(`/cards/${cardId}`, {
        params: {
          fields: "id,name,desc,url,shortUrl,pos,dateLastActivity,idBoard,idList,idMembers,labels,due,dueComplete,closed",
          members: "true",
          member_fields: "id,fullName,username",
          checklists: "all",
          attachments: "true",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get card details: ${error}`);
    }
  }

  async getCardComments(cardId: string): Promise<TrelloComment[]> {
    try {
      const response = await this.client.get(`/cards/${cardId}/actions`, {
        params: {
          filter: "commentCard",
          fields: "id,type,date,data,memberCreator",
          memberCreator: "true",
          memberCreator_fields: "id,fullName,username",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get card comments: ${error}`);
    }
  }

  async addCardComment(cardId: string, comment: string): Promise<TrelloComment> {
    try {
      const response = await this.client.post(`/cards/${cardId}/actions/comments`, {
        text: comment,
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to add card comment: ${error}`);
    }
  }

  async searchCards(query: string, boardId?: string): Promise<TrelloCard[]> {
    try {
      let searchQuery = query;
      if (boardId) {
        searchQuery += ` board:${boardId}`;
      }

      const response = await this.client.get("/search", {
        params: {
          query: searchQuery,
          modelTypes: "cards",
          card_fields: "id,name,desc,url,shortUrl,pos,dateLastActivity,idBoard,idList,idMembers,labels,due,dueComplete,closed",
        },
      });
      return response.data.cards || [];
    } catch (error) {
      throw new Error(`Failed to search cards: ${error}`);
    }
  }

  async getBoardDetails(boardId: string) {
    try {
      const response = await this.client.get(`/boards/${boardId}`, {
        params: {
          fields: "id,name,desc,url,shortUrl,closed,dateLastActivity",
          lists: "open",
          list_fields: "id,name,pos",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get board details: ${error}`);
    }
  }

  async getUserBoards(): Promise<any[]> {
    try {
      const response = await this.client.get("/members/me/boards", {
        params: {
          fields: "id,name,desc,url,shortUrl,closed,dateLastActivity",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get user boards: ${error}`);
    }
  }
}