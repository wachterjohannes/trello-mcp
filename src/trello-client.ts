import axios, { AxiosInstance } from "axios";
import * as dotenv from "dotenv";
import { readFile } from "fs/promises";
import { basename } from "path";
import { credentialsPath, readStoredCredentials } from "./config.js";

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
  isTemplate: boolean;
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

export interface CreateCardParams {
  idList: string;
  name: string;
  desc?: string;
  pos?: number | "top" | "bottom";
  due?: string;
  dueComplete?: boolean;
  idMembers?: string[];
  idLabels?: string[];
  urlSource?: string;
  fileSource?: string;
  mimeType?: string;
  idCardSource?: string;
  keepFromSource?: string;
  address?: string;
  locationName?: string;
  coordinates?: string;
}

/**
 * Properties Trello can carry over from a source card, per
 * POST /1/cards `keepFromSource`.
 */
export const COPYABLE_CARD_PROPERTIES = [
  "attachments",
  "checklists",
  "comments",
  "customFields",
  "due",
  "labels",
  "members",
  "start",
  "stickers",
] as const;

export interface CopyCardParams {
  idCardSource: string;
  idList: string;
  name?: string;
  desc?: string;
  pos?: number | "top" | "bottom";
  /** "all" (default) or a comma-separated subset of COPYABLE_CARD_PROPERTIES. */
  keepFromSource?: string;
}

export interface TrelloList {
  id: string;
  name: string;
  closed: boolean;
  pos: number;
  idBoard: string;
  subscribed: boolean;
}

export interface CreateListParams {
  name: string;
  idBoard: string;
  pos?: number | "top" | "bottom";
}

export interface TrelloLabel {
  id: string;
  idBoard: string;
  name: string;
  color: string | null;
}

export interface CreateLabelParams {
  name: string;
  idBoard: string;
  color?: "yellow" | "purple" | "blue" | "red" | "green" | "orange" | "black" | "sky" | "pink" | "lime";
}

export interface TrelloCheckItem {
  id: string;
  name: string;
  state: "complete" | "incomplete";
  pos: number;
  idChecklist: string;
  due?: string | null;
  idMember?: string | null;
}

export interface TrelloChecklist {
  id: string;
  name: string;
  idCard: string;
  idBoard: string;
  pos: number;
  checkItems: TrelloCheckItem[];
}

export interface CreateChecklistParams {
  idCard: string;
  name: string;
  pos?: number | "top" | "bottom";
  items?: string[];
}

export interface AddChecklistItemParams {
  idChecklist: string;
  name: string;
  pos?: number | "top" | "bottom";
  checked?: boolean;
}

export interface UpdateChecklistItemParams {
  idCard: string;
  idCheckItem: string;
  name?: string;
  state?: "complete" | "incomplete";
  pos?: number | "top" | "bottom";
}

export interface AttachCardLinkParams {
  idCard: string;
  url: string;
  name?: string;
}

export interface AttachCardFileParams {
  idCard: string;
  // Absolute path to a local file to upload as an attachment.
  filePath: string;
  // Optional display name for the attachment (defaults to the file's basename).
  name?: string;
  // Optional MIME type (e.g. "image/png"). Trello infers it when omitted.
  mimeType?: string;
}

export interface TrelloAttachment {
  id: string;
  name: string;
  url: string;
  date: string;
  idMember?: string;
  isUpload?: boolean;
  mimeType?: string;
  bytes?: number | null;
  pos?: number;
}

export interface UpdateCardParams {
  cardId: string;
  name?: string;
  desc?: string;
  closed?: boolean;
  idList?: string;
  idMembers?: string[];
  idLabels?: string[];
  pos?: number | "top" | "bottom";
  due?: string | null;
  dueComplete?: boolean;
  subscribed?: boolean;
  address?: string;
  locationName?: string;
  coordinates?: string;
}

export interface TrelloCustomFieldOption {
  id: string;
  idCustomField: string;
  value: { text: string };
  color?: string;
  pos: number;
}

export interface TrelloCustomField {
  id: string;
  idModel: string;
  modelType: string;
  name: string;
  pos: number;
  type: "text" | "number" | "date" | "checkbox" | "list";
  options?: TrelloCustomFieldOption[];
}

export interface TrelloCustomFieldItem {
  id: string;
  idCustomField: string;
  idModel: string;
  modelType: string;
  idValue?: string;
  value?: {
    text?: string;
    number?: string;
    date?: string;
    checked?: string;
  };
}

// A board custom field definition merged with its current value on a card.
export interface CardCustomFieldValue {
  id: string;
  name: string;
  type: TrelloCustomField["type"];
  options?: TrelloCustomFieldOption[];
  // Human-readable resolved value (dropdown option text, or the raw text/number/date/boolean), or null if unset.
  value: string | number | boolean | null;
  // The selected option ID for list-type fields (null if unset or not a list field).
  idValue: string | null;
}

export interface SetCardCustomFieldParams {
  cardId: string;
  customFieldId: string;
  // For list/dropdown fields: the option ID to select (use "" to clear).
  idValue?: string;
  // For text fields.
  text?: string;
  // For number fields.
  number?: number | string;
  // For date fields (ISO 8601).
  date?: string;
  // For checkbox fields.
  checked?: boolean;
  // Clear a text/number/date/checkbox field. For list fields, pass idValue: "" instead.
  clear?: boolean;
}

export class TrelloClient {
  private client: AxiosInstance;
  private apiKey: string;
  private token: string;
  private baseUrl = "https://api.trello.com/1";

  constructor() {
    // Environment (including a .env file) wins; credentials written by
    // `trello setup` are the fallback so the CLI works from any directory.
    const stored = readStoredCredentials();
    this.apiKey = process.env.TRELLO_API_KEY || stored?.apiKey || "";
    this.token = process.env.TRELLO_TOKEN || stored?.token || "";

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
          fields: "id,name,desc,url,shortUrl,pos,dateLastActivity,idBoard,idList,idMembers,labels,due,dueComplete,closed,isTemplate",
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
          fields: "id,name,desc,url,shortUrl,pos,dateLastActivity,idBoard,idList,idMembers,labels,due,dueComplete,closed,isTemplate",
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
          card_fields: "id,name,desc,url,shortUrl,pos,dateLastActivity,idBoard,idList,idMembers,labels,due,dueComplete,closed,isTemplate",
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

  async createCard(params: CreateCardParams): Promise<TrelloCard> {
    try {
      // Build the request body with all provided parameters
      const requestBody: any = {
        idList: params.idList,
        name: params.name,
      };

      // Add optional parameters if provided
      if (params.desc !== undefined) requestBody.desc = params.desc;
      if (params.pos !== undefined) requestBody.pos = params.pos;
      if (params.due !== undefined) requestBody.due = params.due;
      if (params.dueComplete !== undefined) requestBody.dueComplete = params.dueComplete;
      if (params.idMembers !== undefined) requestBody.idMembers = params.idMembers.join(',');
      if (params.idLabels !== undefined) requestBody.idLabels = params.idLabels.join(',');
      if (params.urlSource !== undefined) requestBody.urlSource = params.urlSource;
      if (params.fileSource !== undefined) requestBody.fileSource = params.fileSource;
      if (params.mimeType !== undefined) requestBody.mimeType = params.mimeType;
      if (params.idCardSource !== undefined) requestBody.idCardSource = params.idCardSource;
      if (params.keepFromSource !== undefined) requestBody.keepFromSource = params.keepFromSource;
      if (params.address !== undefined) requestBody.address = params.address;
      if (params.locationName !== undefined) requestBody.locationName = params.locationName;
      if (params.coordinates !== undefined) requestBody.coordinates = params.coordinates;

      const response = await this.client.post("/cards", requestBody);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to create card: ${error}`);
    }
  }

  /**
   * Creates a card from an existing one — Trello copies description, labels,
   * checklists and custom field values itself, so nothing has to be transcribed.
   */
  async copyCard(params: CopyCardParams): Promise<TrelloCard> {
    const keepFromSource = normalizeKeepFromSource(params.keepFromSource);
    const idCardSource = await this.resolveCardId(params.idCardSource);

    const requestBody: any = {
      idList: params.idList,
      idCardSource,
      keepFromSource,
    };

    if (params.name !== undefined) requestBody.name = params.name;
    if (params.desc !== undefined) requestBody.desc = params.desc;
    if (params.pos !== undefined) requestBody.pos = params.pos;

    try {
      const response = await this.client.post("/cards", requestBody);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to copy card: ${error}`);
    }
  }

  /**
   * Every other endpoint accepts the short link from a
   * https://trello.com/c/<shortLink> URL; `idCardSource` is the one that
   * answers it with a bare "Invalid objectId", so trade it for the full id.
   */
  private async resolveCardId(cardId: string): Promise<string> {
    if (/^[0-9a-f]{24}$/i.test(cardId)) return cardId;

    try {
      const response = await this.client.get(`/cards/${cardId}`, {
        params: { fields: "id" },
      });
      return response.data.id;
    } catch (error) {
      throw new Error(`Failed to resolve source card '${cardId}': ${error}`);
    }
  }

  async getBoardLists(boardId: string): Promise<TrelloList[]> {
    try {
      const response = await this.client.get(`/boards/${boardId}/lists`, {
        params: {
          fields: "id,name,closed,pos,idBoard,subscribed",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get board lists: ${error}`);
    }
  }

  async createList(params: CreateListParams): Promise<TrelloList> {
    try {
      const requestBody: any = {
        name: params.name,
        idBoard: params.idBoard,
      };

      if (params.pos !== undefined) requestBody.pos = params.pos;

      const response = await this.client.post("/lists", requestBody);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to create list: ${error}`);
    }
  }

  async getBoardLabels(boardId: string): Promise<TrelloLabel[]> {
    try {
      const response = await this.client.get(`/boards/${boardId}/labels`, {
        params: {
          fields: "id,idBoard,name,color",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get board labels: ${error}`);
    }
  }

  async createLabel(params: CreateLabelParams): Promise<TrelloLabel> {
    try {
      const requestBody: any = {
        name: params.name,
        idBoard: params.idBoard,
      };

      if (params.color !== undefined) requestBody.color = params.color;

      const response = await this.client.post(`/boards/${params.idBoard}/labels`, requestBody);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to create label: ${error}`);
    }
  }

  async getCardChecklists(cardId: string): Promise<TrelloChecklist[]> {
    try {
      const response = await this.client.get(`/cards/${cardId}/checklists`, {
        params: {
          fields: "id,name,idCard,idBoard,pos",
          checkItems: "all",
          checkItem_fields: "id,name,state,pos,idChecklist,due,idMember",
        },
      });
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get card checklists: ${error}`);
    }
  }

  async createChecklist(params: CreateChecklistParams): Promise<TrelloChecklist> {
    try {
      const requestBody: any = {
        idCard: params.idCard,
        name: params.name,
      };
      if (params.pos !== undefined) requestBody.pos = params.pos;

      const response = await this.client.post("/checklists", requestBody);
      const checklist: TrelloChecklist = response.data;

      if (params.items && params.items.length > 0) {
        for (const item of params.items) {
          await this.addChecklistItem({
            idChecklist: checklist.id,
            name: item,
            pos: "bottom",
          });
        }
        // Re-fetch to include the items in the response
        const refreshed = await this.client.get(`/checklists/${checklist.id}`, {
          params: {
            fields: "id,name,idCard,idBoard,pos",
            checkItems: "all",
            checkItem_fields: "id,name,state,pos,idChecklist,due,idMember",
          },
        });
        return refreshed.data;
      }

      return checklist;
    } catch (error) {
      throw new Error(`Failed to create checklist: ${error}`);
    }
  }

  async addChecklistItem(params: AddChecklistItemParams): Promise<TrelloCheckItem> {
    try {
      const requestBody: any = {
        name: params.name,
      };
      if (params.pos !== undefined) requestBody.pos = params.pos;
      if (params.checked !== undefined) requestBody.checked = params.checked;

      const response = await this.client.post(
        `/checklists/${params.idChecklist}/checkItems`,
        requestBody
      );
      return response.data;
    } catch (error) {
      throw new Error(`Failed to add checklist item: ${error}`);
    }
  }

  async updateChecklistItem(params: UpdateChecklistItemParams): Promise<TrelloCheckItem> {
    try {
      const requestBody: any = {};
      if (params.name !== undefined) requestBody.name = params.name;
      if (params.state !== undefined) requestBody.state = params.state;
      if (params.pos !== undefined) requestBody.pos = params.pos;

      const response = await this.client.put(
        `/cards/${params.idCard}/checkItem/${params.idCheckItem}`,
        requestBody
      );
      return response.data;
    } catch (error) {
      throw new Error(`Failed to update checklist item: ${error}`);
    }
  }

  async deleteChecklist(idChecklist: string): Promise<void> {
    try {
      await this.client.delete(`/checklists/${idChecklist}`);
    } catch (error) {
      throw new Error(`Failed to delete checklist: ${error}`);
    }
  }

  async attachCardLink(params: AttachCardLinkParams): Promise<TrelloAttachment> {
    try {
      const requestBody: any = { url: params.url };
      if (params.name !== undefined) requestBody.name = params.name;
      const response = await this.client.post(
        `/cards/${params.idCard}/attachments`,
        requestBody,
      );
      return response.data;
    } catch (error) {
      throw new Error(`Failed to attach link to card: ${error}`);
    }
  }

  async attachCardFile(params: AttachCardFileParams): Promise<TrelloAttachment> {
    try {
      const buffer = await readFile(params.filePath);
      const fileName = params.name ?? basename(params.filePath);

      const form = new FormData();
      const blob = new Blob([buffer], params.mimeType ? { type: params.mimeType } : {});
      form.append("file", blob, fileName);
      form.append("name", fileName);
      if (params.mimeType !== undefined) form.append("mimeType", params.mimeType);

      const response = await this.client.post(
        `/cards/${params.idCard}/attachments`,
        form,
      );
      return response.data;
    } catch (error) {
      throw new Error(`Failed to attach file to card: ${error}`);
    }
  }

  async getCardAttachments(cardId: string): Promise<TrelloAttachment[]> {
    try {
      const response = await this.client.get(`/cards/${cardId}/attachments`);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to fetch card attachments: ${error}`);
    }
  }

  async updateCard(params: UpdateCardParams): Promise<TrelloCard> {
    try {
      const requestBody: any = {};

      // Add all optional update parameters if provided
      if (params.name !== undefined) requestBody.name = params.name;
      if (params.desc !== undefined) requestBody.desc = params.desc;
      if (params.closed !== undefined) requestBody.closed = params.closed;
      if (params.idList !== undefined) requestBody.idList = params.idList;
      if (params.idMembers !== undefined) requestBody.idMembers = params.idMembers.join(',');
      if (params.idLabels !== undefined) requestBody.idLabels = params.idLabels.join(',');
      if (params.pos !== undefined) requestBody.pos = params.pos;
      if (params.due !== undefined) requestBody.due = params.due;
      if (params.dueComplete !== undefined) requestBody.dueComplete = params.dueComplete;
      if (params.subscribed !== undefined) requestBody.subscribed = params.subscribed;
      if (params.address !== undefined) requestBody.address = params.address;
      if (params.locationName !== undefined) requestBody.locationName = params.locationName;
      if (params.coordinates !== undefined) requestBody.coordinates = params.coordinates;

      const response = await this.client.put(`/cards/${params.cardId}`, requestBody);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to update card: ${error}`);
    }
  }

  async updateLabel(params: { labelId: string; name?: string; color?: string }): Promise<any> {
    try {
      const body: any = {};
      if (params.name !== undefined) body.name = params.name;
      if (params.color !== undefined) body.color = params.color;
      const response = await this.client.put(`/labels/${params.labelId}`, body);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to update label: ${error}`);
    }
  }

  async getBoardCustomFields(boardId: string): Promise<TrelloCustomField[]> {
    try {
      const response = await this.client.get(`/boards/${boardId}/customFields`);
      return response.data;
    } catch (error) {
      throw new Error(`Failed to get board custom fields: ${error}`);
    }
  }

  // Returns every custom field defined on the card's board, each merged with its
  // current value on the card (null when unset). List-type values are resolved to
  // their option text for readability, with the raw option ID exposed as `idValue`.
  async getCardCustomFields(cardId: string): Promise<CardCustomFieldValue[]> {
    try {
      const cardResponse = await this.client.get(`/cards/${cardId}`, {
        params: { fields: "idBoard" },
      });
      const boardId: string = cardResponse.data.idBoard;

      const [fields, items] = await Promise.all([
        this.getBoardCustomFields(boardId),
        this.client
          .get(`/cards/${cardId}/customFieldItems`)
          .then((r) => r.data as TrelloCustomFieldItem[]),
      ]);

      const itemsByField = new Map<string, TrelloCustomFieldItem>();
      for (const item of items) {
        itemsByField.set(item.idCustomField, item);
      }

      return fields.map((field) => {
        const item = itemsByField.get(field.id);
        let value: string | number | boolean | null = null;
        let idValue: string | null = null;

        if (item) {
          if (field.type === "list") {
            idValue = item.idValue ?? null;
            const option = field.options?.find((o) => o.id === item.idValue);
            value = option ? option.value.text : null;
          } else if (item.value) {
            if (item.value.text !== undefined) value = item.value.text;
            else if (item.value.number !== undefined) value = Number(item.value.number);
            else if (item.value.date !== undefined) value = item.value.date;
            else if (item.value.checked !== undefined) value = item.value.checked === "true";
          }
        }

        return {
          id: field.id,
          name: field.name,
          type: field.type,
          options: field.options,
          value,
          idValue,
        };
      });
    } catch (error) {
      throw new Error(`Failed to get card custom fields: ${error}`);
    }
  }

  async setCardCustomField(params: SetCardCustomFieldParams): Promise<TrelloCustomFieldItem> {
    try {
      let body: any;

      if (params.idValue !== undefined) {
        // List/dropdown field: select an option (or "" to clear).
        body = { idValue: params.idValue };
      } else if (params.clear) {
        // Clear a text/number/date/checkbox field.
        body = { value: "" };
      } else if (params.text !== undefined) {
        body = { value: { text: params.text } };
      } else if (params.number !== undefined) {
        body = { value: { number: String(params.number) } };
      } else if (params.date !== undefined) {
        body = { value: { date: params.date } };
      } else if (params.checked !== undefined) {
        body = { value: { checked: params.checked ? "true" : "false" } };
      } else {
        throw new Error(
          "No value provided. Supply one of idValue, text, number, date, checked, or clear."
        );
      }

      const response = await this.client.put(
        `/cards/${params.cardId}/customField/${params.customFieldId}/item`,
        body
      );
      return response.data;
    } catch (error) {
      throw new Error(`Failed to set card custom field: ${error}`);
    }
  }
}

/**
 * Trello silently ignores an unknown `keepFromSource` entry, and the copy then
 * lacks that property with no error — so reject it here instead.
 */
function normalizeKeepFromSource(value: string | undefined): string {
  if (value === undefined || value.trim() === "") return "all";

  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 1 && entries[0] === "all") return "all";

  const unknown = entries.filter(
    (entry) => !(COPYABLE_CARD_PROPERTIES as readonly string[]).includes(entry)
  );
  if (unknown.length > 0) {
    throw new Error(
      `Unknown keepFromSource value${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}. ` +
        `Use 'all' or a comma-separated subset of: ${COPYABLE_CARD_PROPERTIES.join(", ")}.`
    );
  }

  return entries.join(",");
}
